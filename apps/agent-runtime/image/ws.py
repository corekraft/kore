import base64
import hashlib
import os
import struct
import threading

TEXT = 1
BINARY = 2
CLOSE = 8
PING = 9
PONG = 10
MAX_FRAME = 1 << 20


def accept_key(key):
    digest = hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()
    return base64.b64encode(digest).decode()


class Connection:
    def __init__(self, reader, writer, masks):
        self.reader = reader
        self.writer = writer
        self.masks = masks
        self.lock = threading.Lock()

    def send(self, opcode, payload=b""):
        size = len(payload)
        masked = 0x80 if self.masks else 0
        if size < 126:
            head = struct.pack("!BB", 0x80 | opcode, masked | size)
        elif size < 65536:
            head = struct.pack("!BBH", 0x80 | opcode, masked | 126, size)
        else:
            head = struct.pack("!BBQ", 0x80 | opcode, masked | 127, size)
        if self.masks:
            mask = os.urandom(4)
            head += mask
            payload = apply(mask, payload)
        with self.lock:
            self.writer(head + payload)

    def receive(self):
        while True:
            head = self.reader.read(2)
            if len(head) < 2:
                return CLOSE, b""
            opcode, size = head[0] & 0x0F, head[1] & 0x7F
            if size == 126:
                size = struct.unpack("!H", self.reader.read(2))[0]
            elif size == 127:
                size = struct.unpack("!Q", self.reader.read(8))[0]
            if size > MAX_FRAME:
                return CLOSE, b""
            mask = self.reader.read(4) if head[1] & 0x80 else None
            payload = self.reader.read(size)
            if mask:
                payload = apply(mask, payload)
            if opcode == PING:
                self.send(PONG, payload)
            elif opcode != PONG:
                return opcode, payload

    def close(self):
        self.reader.close()


def apply(mask, payload):
    return bytes(byte ^ mask[index % 4] for index, byte in enumerate(payload))
