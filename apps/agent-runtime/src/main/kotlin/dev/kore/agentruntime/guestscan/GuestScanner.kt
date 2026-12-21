package dev.kore.agentruntime.guestscan

data class Finding(val place: String)

class GuestScanner(needles: List<String>) {
    private val textNeedles = needles.filter { it.isNotEmpty() }
    private val byteNeedles = textNeedles.map { it.toByteArray(Charsets.UTF_8) }

    init {
        require(textNeedles.isNotEmpty()) {
            "GuestScanner got no non-empty needle; give it at least one non-empty needle"
        }
    }

    fun scan(guest: GuestView): List<Finding> =
        fileFindings(guest) + environmentFindings(guest) + commandLineFindings(guest)

    private fun fileFindings(guest: GuestView): List<Finding> =
        guest.files()
            .filter { file -> byteNeedles.any { contains(file.bytes, it) } }
            .map { Finding("file ${it.path}") }
            .toList()

    private fun environmentFindings(guest: GuestView): List<Finding> =
        guest.environment()
            .filterValues(::holdsNeedle)
            .keys
            .map { Finding("env $it") }

    private fun commandLineFindings(guest: GuestView): List<Finding> =
        guest.commandLines()
            .withIndex()
            .filter { holdsNeedle(it.value) }
            .map { Finding("cmdline ${it.index}") }

    private fun holdsNeedle(text: String): Boolean = textNeedles.any { text.contains(it) }

    private fun contains(haystack: ByteArray, needle: ByteArray): Boolean {
        if (needle.size > haystack.size) return false
        for (start in 0..haystack.size - needle.size) {
            if (matchesAt(haystack, needle, start)) return true
        }
        return false
    }

    private fun matchesAt(haystack: ByteArray, needle: ByteArray, start: Int): Boolean {
        for (offset in needle.indices) {
            if (haystack[start + offset] != needle[offset]) return false
        }
        return true
    }
}
