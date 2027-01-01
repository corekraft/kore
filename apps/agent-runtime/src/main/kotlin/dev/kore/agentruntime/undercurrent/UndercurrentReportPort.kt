package dev.kore.agentruntime.undercurrent

import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration
import tools.jackson.databind.json.JsonMapper

class UndercurrentReportPort(
    private val baseUrl: String,
    private val tokenFile: String,
    private val client: HttpClient = HttpClient.newHttpClient(),
    private val readTokenFile: (String) -> String = { Files.readString(Path.of(it)) },
) : ReportPort {
    override fun send(report: SandboxReport): ReportAnswer {
        if (baseUrl.isBlank()) {
            return ReportAnswer.Failed(
                "No value for undercurrent.base, so the report has no address. " +
                    "Turn on the chart feature agent-runtime-sandbox-reports, which sets undercurrent.base, " +
                    "or set undercurrent.base to the base address of Undercurrent.",
            )
        }
        val token =
            readToken()
                ?: return ReportAnswer.Failed(
                    "The token file of $TOKEN_SETTING could not be read, or it holds no token. " +
                        "Check that the chart mounts the projected service account token there.",
                )
        val request =
            try {
                HttpRequest.newBuilder(URI.create(baseUrl.trimEnd('/') + PATH))
                    .header("Content-Type", "application/json")
                    .header("Authorization", "Bearer $token")
                    .timeout(TIMEOUT)
                    .POST(HttpRequest.BodyPublishers.ofString(bodyOf(report)))
                    .build()
            } catch (failure: IllegalArgumentException) {
                return ReportAnswer.Failed("$BASE_SETTING is not a web address. Set it to the base address of Undercurrent.")
            }
        val status =
            try {
                client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode()
            } catch (failure: IOException) {
                return ReportAnswer.Failed("Undercurrent did not answer. Check that $BASE_SETTING is reachable from the service.")
            } catch (failure: InterruptedException) {
                Thread.currentThread().interrupt()
                return ReportAnswer.Failed("Undercurrent did not answer. Check that $BASE_SETTING is reachable from the service.")
            }
        return if (status == ACCEPTED) ReportAnswer.Accepted else ReportAnswer.Failed(fixFor(status))
    }

    private fun fixFor(status: Int): String =
        when (status) {
            401 -> "Undercurrent refused the token with 401. Check the projected token in the file of $TOKEN_SETTING."
            403 -> "Undercurrent refused the product with 403. Check the subjects setting of Undercurrent."
            404 ->
                "Undercurrent answered 404: it has no route $PATH. Turn on the flag undercurrent.registration in Undercurrent, " +
                    "or check $BASE_SETTING."
            422 ->
                "Undercurrent refused the report with 422. Turn on the flag undercurrent.cockpit-sandboxes in Undercurrent, " +
                    "or read the refusals in the Undercurrent log."
            else -> "Undercurrent refused the report with status $status. Read the Undercurrent log for that status."
        }

    private fun bodyOf(report: SandboxReport): String =
        MAPPER.writeValueAsString(
            linkedMapOf(
                "schemaVersion" to 1,
                "kind" to "sandbox",
                "observedAt" to report.observedAt.toString(),
                "product" to report.product,
                "lane" to report.lane,
                "sandbox" to report.sandbox,
                "state" to report.state.word,
                "workItem" to mapOf("link" to report.workLink),
            ),
        )

    private fun readToken(): String? =
        try {
            readTokenFile(tokenFile).trim().ifBlank { null }?.takeIf { token -> token.all { it in '!'..'~' } }
        } catch (failure: IOException) {
            null
        }

    private companion object {
        const val BASE_SETTING = "agent-runtime.undercurrent.base"
        const val TOKEN_SETTING = "agent-runtime.undercurrent.token-file"
        const val PATH = "/api/registration/subjects"
        const val ACCEPTED = 202
        val TIMEOUT: Duration = Duration.ofSeconds(10)
        val MAPPER = JsonMapper.builder().build()
    }
}
