package dev.kore.agentruntime.sandbox

import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assumptions.assumeFalse
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

class CredentialCheckScriptTest {
    @TempDir
    lateinit var directory: Path

    private lateinit var config: Path
    private var exit = 0

    private val shell = object : SandboxActions {
        override fun suspend(id: String) = error("The check suspends nothing.")

        override fun resume(id: String) = error("The check resumes nothing.")

        override fun run(id: String, command: String): CommandResult {
            val process = ProcessBuilder("sh", "-c", command)
            process.environment()["CLAUDE_CONFIG_DIR"] = config.toString()
            exit = process.start().waitFor()
            return CommandResult("", "", exit)
        }
    }

    private fun answerFor(folder: Path): Int {
        config = folder
        runCatching { CommandSignIn(FakeSandboxCluster(), shell).hasSignedIn("7") }
        return exit
    }

    private fun folder(name: String): Path = Files.createDirectories(directory.resolve(name))

    private fun link(name: String, target: Path): Path = Files.createSymbolicLink(directory.resolve(name), target)

    @Test
    fun `the check answers 10 for a credential file, and 11 only where it can see that there is none`() {
        val signedIn = folder("signed-in")
        Files.createFile(signedIn.resolve(".credentials.json"))

        assertEquals(10, answerFor(signedIn))
        assertEquals(11, answerFor(folder("empty")))
        assertEquals(11, answerFor(directory.resolve("not-made-yet")))
    }

    @Test
    fun `the check answers 12 where it cannot tell if there is a credential file`() {
        val asDirectory = folder("as-directory")
        Files.createDirectories(asDirectory.resolve(".credentials.json"))
        val selfLinked = folder("self-linked")
        val loop = selfLinked.resolve(".credentials.json")
        Files.createSymbolicLink(loop, loop)
        val plain = Files.createFile(directory.resolve("plain"))
        Files.setPosixFilePermissions(plain, PosixFilePermissions.fromString("rwx------"))

        assertEquals(12, answerFor(asDirectory))
        assertEquals(12, answerFor(selfLinked))
        assertEquals(12, answerFor(link("looping", directory.resolve("looping"))))
        assertEquals(12, answerFor(plain))
        assertEquals(12, answerFor(directory.resolve("no-parent").resolve("config")))
    }

    @Test
    fun `the check answers 12 for a link into a folder that cannot be searched`() {
        val closed = folder("closed")
        val config = Files.createDirectories(closed.resolve("config"))
        Files.createFile(config.resolve(".credentials.json"))
        val fileLink = folder("file-link")
        Files.createSymbolicLink(fileLink.resolve(".credentials.json"), config.resolve(".credentials.json"))
        val folderLink = link("folder-link", config)
        Files.setPosixFilePermissions(closed, PosixFilePermissions.fromString("---------"))
        try {
            assumeFalse(Files.isExecutable(closed), "this user can search every folder")

            assertEquals(12, answerFor(fileLink))
            assertEquals(12, answerFor(folderLink))
            assertEquals(12, answerFor(config))
        } finally {
            Files.setPosixFilePermissions(closed, PosixFilePermissions.fromString("rwx------"))
        }
    }
}
