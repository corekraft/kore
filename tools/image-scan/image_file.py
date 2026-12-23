import json
import shutil
import tarfile
import tempfile

import archives

LAYER_BYTES = 20 * 1024**3


def configuration(data):
    config = json.loads(data)
    settings = config.get("config") or {}
    for variable in settings.pop("Env", None) or []:
        name, _, value = variable.partition("=")
        yield "env/" + name, value.encode()
    for name, value in (settings.pop("Labels", None) or {}).items():
        yield "label/" + name, value.encode()
    yield "configuration", json.dumps(config).encode()


def stop(label, error):
    if getattr(error, "errno", None):
        raise error
    raise archives.unread(label, "it is broken (%s)" % type(error).__name__) from error


def unpacked(stream, plain, label):
    head = stream.read(8)
    stream.seek(0)
    if head.startswith(archives.CLOSED):
        raise archives.unread(label, "it is packed in a format that the step cannot open")
    try:
        if factory := archives.factory_for(head):
            archives.inflate(stream, plain, factory, label, LAYER_BYTES)
        else:
            shutil.copyfileobj(stream, plain)
    except MemoryError:
        raise archives.unread(label, "it does not fit in memory") from None
    except archives.BROKEN as error:
        stop(label, error)
    if plain.tell() > LAYER_BYTES:
        raise archives.unread(label, "it is larger than %d bytes" % LAYER_BYTES)
    plain.seek(0)


def regular_files(plain):
    with tarfile.open(fileobj=plain, mode="r:") as archive:
        count = sum(1 for member in archive if member.isreg())
    plain.seek(0)
    return count


def layer_files(stream, label, max_depth, max_bytes):
    with tempfile.TemporaryFile() as plain:
        unpacked(stream, plain, label)
        expected = regular_files(plain)
        read = 0
        for name, data in archives.tar_members(plain, label, max_bytes):
            read += name != archives.NAMES
            for path, inner in archives.walk(name, data, label, max_depth, max_bytes):
                yield label + path, path, inner
        if read != expected:
            raise archives.ScanError(
                "%sholds %d files, and the step read %d, so nothing is pushed. Ask the images lead to look at "
                "tools/image-scan." % (label, expected, read)
            )


def files(path, max_depth=archives.MAX_DEPTH, max_bytes=archives.MAX_BYTES):
    try:
        with tarfile.open(path) as image:
            def blob(name):
                return archives.bounded(image.extractfile(name), name, max_bytes)

            manifest = blob("manifest.json")
            listed = json.loads(manifest)
            if len(listed) != 1:
                raise archives.ScanError(
                    "The image file %s holds %d images, and the push sends one, so nothing is pushed. Build each image "
                    "into its own file." % (path, len(listed))
                )
            yield "manifest", "manifest", manifest
            for name, data in configuration(blob(listed[0]["Config"])):
                place = name if name == "configuration" else "configuration: " + name
                yield place, name, data
            for number, layer in enumerate(listed[0]["Layers"], start=1):
                yield from layer_files(image.extractfile(layer), "layer %d: " % number, max_depth, max_bytes)
    except (*archives.BROKEN, KeyError) as error:
        stop("the image file %s" % path, error)
