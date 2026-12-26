"""The unit exchanged between the simulation, the faults and the publisher."""

import json
from dataclasses import dataclass
from datetime import datetime
from typing import Any


@dataclass(frozen=True)
class Message:
    topic: str
    occurred_at: datetime
    send_at: datetime
    """When the message leaves the device, in simulated time."""
    body: dict[str, Any]

    @property
    def device(self) -> str:
        """Identity of the sender, organization/site/asset, also its MQTT username."""
        return "/".join(self.topic.split("/")[2:5])

    def encode(self) -> bytes:
        return json.dumps(self.body, separators=(",", ":")).encode()
