package dev.kore.agentruntime.access

import java.io.IOException
import java.nio.file.Files
import java.nio.file.NoSuchFileException
import java.nio.file.Path
import org.slf4j.LoggerFactory

private const val SUBJECT_FILE = "person-subject"
private const val LOGIN_FILE = "owner-login"

class PersonValues(
    val clientId: String = "",
    val subject: String = "",
    val ownerLogin: String = "",
) {
    companion object {
        private val log = LoggerFactory.getLogger(PersonValues::class.java)

        fun read(
            clientId: String,
            directory: Path,
        ): PersonValues {
            val values =
                PersonValues(clientId, value(directory.resolve(SUBJECT_FILE)), value(directory.resolve(LOGIN_FILE)))
            log.info("person set: {}", yesOrNo(values.clientId.isNotBlank() && values.subject.isNotEmpty()))
            log.info("owner login set: {}", yesOrNo(values.ownerLogin.isNotEmpty()))
            return values
        }

        private fun value(file: Path): String =
            try {
                Files.readString(file).trim()
            } catch (absent: NoSuchFileException) {
                ""
            } catch (unreadable: IOException) {
                log.warn(
                    "Cannot read the file {}, so it counts as not set. Fix the mount of the ConfigMap " +
                        "agent-runtime-person, then restart the service.",
                    file,
                    unreadable,
                )
                ""
            }

        private fun yesOrNo(set: Boolean) = if (set) "yes" else "no"
    }
}
