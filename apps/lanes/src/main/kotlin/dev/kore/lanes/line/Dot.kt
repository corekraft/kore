package dev.kore.lanes.line

enum class Size {
    SMALL,
    MEDIUM,
    LARGE,
}

enum class Colour {
    GREEN,
    AMBER,
    RED,
    GREY,
}

enum class Ring {
    PLAIN,
    DOUBLE,
    THICK,
    DOTTED,
}

enum class Band(val colour: Colour, val sign: String, val ring: Ring) {
    NORMAL(Colour.GREEN, "ok", Ring.PLAIN),
    LATE(Colour.AMBER, "late", Ring.DOUBLE),
    OLD(Colour.RED, "old", Ring.THICK),
    UNKNOWN(Colour.GREY, "?", Ring.DOTTED),
}

data class Dot(val size: Size, val band: Band) {
    val colour: Colour get() = band.colour
    val sign: String get() = band.sign
    val ring: Ring get() = band.ring
}
