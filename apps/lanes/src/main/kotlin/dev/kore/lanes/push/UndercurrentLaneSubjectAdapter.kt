package dev.kore.lanes.push

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration

class UndercurrentLaneSubjectAdapter(
    private val baseUrl: String,
    private val tokenFile: String,
    private val flags: FlagSource,
    private val log: (String) -> Unit,
    private val readTokenFile: (String) -> String = { Files.readString(Path.of(it)) },
    private val client: HttpClient = HttpClient.newHttpClient(),
) : LaneSubjectPort {
    override fun push(subject: LaneSubject): PushResult {
        if (!isOn(FLAG, flags)) {
            return PushResult.Failed("The push makes no call while the flag $FLAG is off. Turn $FLAG on, then push again.")
        }
        if (baseUrl.isBlank()) {
            return PushResult.Failed("No value for $BASE_SETTING, so the push has no address. Set $BASE_SETTING to the base address of Undercurrent, then push again.")
        }
        if (tokenFile.isBlank()) {
            return PushResult.Failed("No value for $TOKEN_SETTING, so the push has no token. Set $TOKEN_SETTING to the file that holds the service account token, then push again.")
        }
        val token =
            readToken()
                ?: return PushResult.Failed(
                    "The token file of $TOKEN_SETTING could not be read, or it does not hold one line with a token. Check that the chart mounts the file and that it holds one line, then push again.",
                )
        val request =
            try {
                HttpRequest.newBuilder(URI.create(baseUrl.trimEnd('/') + PATH))
                    .header("Content-Type", "application/json")
                    .header("Authorization", "Bearer $token")
                    .timeout(TIMEOUT)
                    .POST(HttpRequest.BodyPublishers.ofString(subject.toJson()))
                    .build()
            } catch (failure: IllegalArgumentException) {
                return PushResult.Failed("$BASE_SETTING is not a web address. Set it to the base address of Undercurrent, then push again.")
            }
        val status =
            try {
                client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode()
            } catch (failure: IOException) {
                return unreachable()
            } catch (failure: InterruptedException) {
                Thread.currentThread().interrupt()
                return unreachable()
            }
        if (status == ACCEPTED) return PushResult.Accepted
        log("undercurrent-refused $status")
        return PushResult.Failed(
            "Undercurrent refused the push with status $status. ${fixFor(status)} Then push again.",
        )
    }

    private fun fixFor(status: Int): String =
        when (status) {
            401 -> "A 401 means Undercurrent refused the token. Check the token in the file of $TOKEN_SETTING."
            403 -> "A 403 means the subject of the token may not write this product. Add subject=product to UNDERCURRENT_REGISTRATION_SUBJECTS."
            404 -> "A 404 means the address of $BASE_SETTING serves no $PATH route. Check $BASE_SETTING, and that the deployed Undercurrent has the route."
            422 -> "A 422 means Undercurrent refused the body. Read the Undercurrent log for the field it names."
            else -> "Read the Undercurrent log for status $status."
        }

    private fun readToken(): String? =
        try {
            readTokenFile(tokenFile).trim().ifBlank { null }?.takeIf { token -> token.all { it in '!'..'~' } }
        } catch (failure: IOException) {
            null
        }

    private fun unreachable(): PushResult.Failed =
        PushResult.Failed("Undercurrent did not answer the push. Check that $BASE_SETTING is reachable from the service, then push again.")

    private companion object {
        const val FLAG = "lanes-undercurrent-push"
        const val BASE_SETTING = "lanes.undercurrent.base"
        const val TOKEN_SETTING = "lanes.undercurrent.token-file"
        const val PATH = "/api/registration/subjects"
        const val ACCEPTED = 202
        val TIMEOUT: Duration = Duration.ofSeconds(10)
    }
}
