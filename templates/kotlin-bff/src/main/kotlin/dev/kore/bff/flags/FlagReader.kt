package dev.kore.bff.flags

import tools.jackson.core.JacksonException
import tools.jackson.databind.ObjectMapper
import java.nio.file.Files
import java.nio.file.NoSuchFileException
import java.nio.file.Path
import java.time.Duration
import java.time.Instant

class FlagReader(
    private val directory: Path,
    private val now: () -> Instant,
) {
    private var onFlags: Set<String> = emptySet()
    private var readAt: Instant? = null

    @Synchronized
    fun isOn(flag: String): Boolean {
        val current = now()
        val last = readAt
        if (last == null || Duration.between(last, current) >= REREAD_EVERY) {
            onFlags = read()
            readAt = current
        }
        return flag in onFlags
    }

    private fun read(): Set<String> {
        val bytes = try {
            Files.readAllBytes(directory.resolve(FILE))
        } catch (missing: NoSuchFileException) {
            return emptySet()
        }
        val root = try {
            MAPPER.readTree(bytes)
        } catch (malformed: JacksonException) {
            return emptySet()
        }
        if (!root.isObject) {
            return emptySet()
        }
        return root.properties()
            .filter { (_, value) -> value.isBoolean && value.booleanValue() }
            .map { (name, _) -> name }
            .toSet()
    }

    companion object {
        const val FILE = "flags.json"
        val REREAD_EVERY: Duration = Duration.ofSeconds(30)
        private val MAPPER = ObjectMapper()
    }
}
