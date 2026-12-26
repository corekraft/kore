package dev.kore.lanes.credentials

import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path

interface CredentialSource {
    fun read(reference: String): String?
}

class CredentialUnreadable(path: String) :
    RuntimeException(
        "The credential file $path could not be read. Check that the chart mounts the file and that the service can read it, or unset lanes.github.credential-file to read the environment variable instead."
    )

fun chartVariableName(reference: String): String = reference.uppercase().replace('-', '_')

fun chartCredentialConfigured(filePath: String, environment: (String) -> String?, reference: String): Boolean =
    filePath.isNotBlank() || environment(chartVariableName(reference))?.isNotBlank() == true

class ChartCredentialSource(
    private val filePath: String,
    private val environment: (String) -> String?,
    private val readFile: (String) -> String = { Files.readString(Path.of(it)) },
) : CredentialSource {
    override fun read(reference: String): String? {
        val raw =
            if (filePath.isBlank()) {
                environment(chartVariableName(reference))
            } else {
                readConfiguredFile()
            }
        return raw?.trim()?.ifBlank { null }
    }

    private fun readConfiguredFile(): String =
        try {
            readFile(filePath)
        } catch (failure: IOException) {
            throw CredentialUnreadable(filePath)
        }
}
