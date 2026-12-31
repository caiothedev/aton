"""MQTT publishers with bounded memory, one connection per device."""

import logging
import threading
from collections import deque
from collections.abc import Mapping

import paho.mqtt.client as mqtt
from paho.mqtt.enums import CallbackAPIVersion
from paho.mqtt.reasoncodes import ReasonCode

log = logging.getLogger("simulator")


class Publisher:
    # Messages waiting for the broker's acknowledgement before publish() blocks.
    WINDOW = 100

    def __init__(
        self,
        host: str,
        port: int,
        username: str,
        password: str,
        ca_file: str | None = None,
        timeout: float = 30,
    ):
        self._timeout = timeout
        self._pending: deque[mqtt.MQTTMessageInfo] = deque()
        self._connected = threading.Event()
        self._refusal: ReasonCode | None = None
        self._client = mqtt.Client(
            CallbackAPIVersion.VERSION2,
            # Unlike 3.1.1, version 5 tells the publisher about refused messages.
            protocol=mqtt.MQTTv5,
        )
        self._client.username_pw_set(username, password)
        # Always encrypted and verified; without ca_file, by the system authorities.
        self._client.tls_set(ca_certs=ca_file)
        self._client.on_connect = self._on_connect
        self._client.on_publish = self._on_publish
        self._client.connect(host, port)
        self._client.loop_start()
        if not self._connected.wait(timeout):
            self._client.loop_stop()
            raise ConnectionError(f"no answer from MQTT broker at {host}:{port}")
        if self._refusal is not None:
            self._client.loop_stop()
            raise ConnectionError(f"MQTT broker refused the connection: {self._refusal}")

    def _on_connect(
        self,
        client: mqtt.Client,
        userdata: object,
        flags: mqtt.ConnectFlags,
        reason: ReasonCode,
        properties: object,
    ) -> None:
        self._refusal = reason if reason.is_failure else None
        if reason.is_failure and self._connected.is_set():
            # The client keeps trying; a live simulation would otherwise be silent.
            log.warning("reconnection refused by the MQTT broker: %s", reason)
        self._connected.set()

    def _on_publish(
        self,
        client: mqtt.Client,
        userdata: object,
        mid: int,
        reason: ReasonCode,
        properties: object,
    ) -> None:
        if reason.is_failure:
            self._refusal = reason

    def publish(self, topic: str, payload: bytes) -> None:
        self._pending.append(self._client.publish(topic, payload, qos=1))
        while len(self._pending) >= self.WINDOW:
            self._wait_oldest()

    def close(self) -> None:
        """Wait for every acknowledgement, then disconnect."""
        try:
            while self._pending:
                self._wait_oldest()
        finally:
            self._client.disconnect()
            self._client.loop_stop()

    def _wait_oldest(self) -> None:
        info = self._pending.popleft()
        info.wait_for_publish(self._timeout)
        if not info.is_published():
            raise TimeoutError(f"message {info.mid} was not acknowledged by the MQTT broker")
        if self._refusal is not None:
            raise PermissionError(f"MQTT broker refused a message: {self._refusal}")


class Fleet:
    """Connects every device with its own credential, as real devices would."""

    def __init__(
        self,
        host: str,
        port: int,
        credentials: Mapping[str, str],
        ca_file: str | None = None,
    ):
        self._publishers: dict[str, Publisher] = {}
        try:
            for username, password in credentials.items():
                self._publishers[username] = Publisher(host, port, username, password, ca_file)
        except BaseException:
            self.close()
            raise

    def publish(self, username: str, topic: str, payload: bytes) -> None:
        self._publishers[username].publish(topic, payload)

    def close(self) -> None:
        for publisher in self._publishers.values():
            publisher.close()
