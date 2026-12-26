"""MQTT publisher with bounded memory."""

import threading
from collections import deque

import paho.mqtt.client as mqtt
from paho.mqtt.enums import CallbackAPIVersion
from paho.mqtt.reasoncodes import ReasonCode


class Publisher:
    # Messages waiting for the broker's acknowledgement before publish() blocks.
    WINDOW = 100

    def __init__(self, host: str, port: int, username: str, password: str, timeout: float = 30):
        self._timeout = timeout
        self._pending: deque[mqtt.MQTTMessageInfo] = deque()
        self._connected = threading.Event()
        self._refusal: ReasonCode | None = None
        self._client = mqtt.Client(CallbackAPIVersion.VERSION2)
        self._client.username_pw_set(username, password)
        self._client.on_connect = self._on_connect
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
        self._connected.set()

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
