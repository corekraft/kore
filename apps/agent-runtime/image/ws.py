import base64
import hashlib
import os
import struct
import threading

CONTINUATION = 0
TEXT = 1
BINARY = 2
CLOSE = 8
PING = 9
PONG = 10
MAX_FRAME = 1 << 20
MAX_CONTROL = 125


def accept_key(key):
    digest = hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()
    return base64.b64encode(digest).decode()


class Connection:
    def __init__(self, reader, writer, masks, arm=lambda: None):
        self.reader = reader
        self.writer = writer
        self.masks = masks
        self.arm = arm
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
        kind, message = None, bytearray()
        while True:
            if kind is None:
                self.arm()
            head = self.reader.read(2)
            if not head and kind is None:
                return CLOSE, b""
            if len(head) < 2:
                raise ValueError("the connection ended inside a message. Send each message whole.")
            final, opcode, size = head[0] & 0x80, head[0] & 0x0F, head[1] & 0x7F
            if size == 126:
                size = struct.unpack("!H", self.exactly(2))[0]
            elif size == 127:
                size = struct.unpack("!Q", self.exactly(8))[0]
            if len(message) + size > MAX_FRAME:
                raise ValueError("the message is over %d bytes. Send smaller messages." % MAX_FRAME)
            mask = self.exactly(4) if head[1] & 0x80 else None
            payload = self.exactly(size)
            if mask:
                payload = apply(mask, payload)
            if opcode >= CLOSE:
                if not final or size > MAX_CONTROL:
                    raise ValueError("a control frame is fragmented or too long. Send it whole, in 125 bytes.")
                if opcode == PING:
                    self.send(PONG, payload)
                elif opcode != PONG:
                    return opcode, payload
                continue
            if (opcode == CONTINUATION) == (kind is None):
                raise ValueError("the fragments are out of order. Send the fragments in order.")
            kind = kind or opcode
            message += payload
            if final:
                return kind, bytes(message)

    def exactly(self, size):
        data = self.reader.read(size)
        if len(data) < size:
            raise ValueError("the connection ended inside a frame. Send each frame whole.")
        return data


def apply(mask, payload):
    return bytes(byte ^ mask[index % 4] for index, byte in enumerate(payload))
