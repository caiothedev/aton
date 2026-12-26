"""Device and connection faults, applied after the physics.

Keeping them apart means a broken sensor never changes the simulated energy: the
same scenario without faults tells what really happened.
"""

import heapq
import random
from collections.abc import Iterable, Iterator
from dataclasses import replace
from datetime import timedelta

from aton_simulator.config import (
    Delayed,
    DeviceFault,
    Duplicated,
    InvalidReading,
    Offline,
    Scenario,
)
from aton_simulator.message import Message


def deliver(scenario: Scenario, messages: Iterable[Message]) -> Iterator[Message]:
    """Apply the faults and yield the messages in sending order."""
    faults = [
        # One generator each, so adding a fault does not change the others.
        (event, random.Random(f"{scenario.seed}/fault/{index}"))
        for index, event in enumerate(scenario.events)
        if isinstance(event, DeviceFault)
    ]
    start = scenario.start
    waiting: list[tuple[float, int, Message]] = []
    order = 0
    for message in messages:
        now = (message.occurred_at - start).total_seconds()
        while waiting and waiting[0][0] <= now:
            yield heapq.heappop(waiting)[2]
        for copy in _apply(faults, message, now / 3600):
            order += 1
            heapq.heappush(waiting, ((copy.send_at - start).total_seconds(), order, copy))
    while waiting:
        yield heapq.heappop(waiting)[2]


def _apply(
    faults: list[tuple[DeviceFault, random.Random]], message: Message, hour: float
) -> list[Message]:
    asset = message.device.split("/")[-1]
    copies = 1
    for fault, rng in faults:
        if fault.asset_id not in (None, asset) or not fault.active(hour):
            continue
        # Drawn for every message in the window, whatever the other faults do.
        hit = rng.random() < fault.probability
        amount = rng.random()
        if not hit:
            continue
        match fault:
            case Offline():
                copies = 0
            case Duplicated():
                copies *= 2
            case Delayed():
                delay = timedelta(seconds=round(amount * fault.max_delay_seconds, 3))
                message = replace(message, send_at=message.send_at + delay)
            case InvalidReading():
                payload = message.body["payload"]
                if fault.field not in payload:
                    raise ValueError(f"{asset} has no field {fault.field!r}")
                body = {**message.body, "payload": {**payload, fault.field: fault.value}}
                message = replace(message, body=body)
    return [message] * copies
