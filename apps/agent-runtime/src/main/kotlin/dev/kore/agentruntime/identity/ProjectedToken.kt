package dev.kore.agentruntime.identity

import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path

internal val READ_TOKEN_FILE: (String) -> String = { Files.readString(Path.of(it)) }

internal fun readProjectedToken(path: String, read: (String) -> String = READ_TOKEN_FILE): String? =
    try {
        read(path).trim().ifBlank { null }?.takeIf { token -> token.all { it in '!'..'~' } }
    } catch (failure: IOException) {
        null
    }
