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
    private var flagStates: Map<String, Boolean> = emptyMap()
    private var readAt: Instant? = null

    fun isOn(flag: String): Boolean = states()[flag] == true

    @Synchronized
    fun states(): Map<String, Boolean> {
        val current = now()
        val last = readAt
        if (last == null || Duration.between(last, current) >= REREAD_EVERY) {
            flagStates = read()
            readAt = current
        }
        return flagStates
    }

    private fun read(): Map<String, Boolean> {
        val bytes = try {
            Files.readAllBytes(directory.resolve(FILE))
        } catch (missing: NoSuchFileException) {
            return emptyMap()
        }
        val root = try {
            MAPPER.readTree(bytes)
        } catch (malformed: JacksonException) {
            return emptyMap()
        }
        if (!root.isObject) {
            return emptyMap()
        }
        return root.properties()
            .filter { (_, value) -> value.isBoolean }
            .associate { (name, value) -> name to value.booleanValue() }
    }

    companion object {
        const val FILE = "flags.json"
        val REREAD_EVERY: Duration = Duration.ofSeconds(30)
        private val MAPPER = ObjectMapper()
    }
}
