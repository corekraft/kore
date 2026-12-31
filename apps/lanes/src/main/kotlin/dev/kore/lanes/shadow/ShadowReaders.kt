package dev.kore.lanes.shadow

import java.io.IOException
import java.net.URI
import java.net.URISyntaxException
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Path
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private val SHADOW_MAPPER: JsonMapper = JsonMapper.builder().build()
private const val SHADOW_HTTP_TIMEOUT_SECONDS = 10L
private const val SHADOW_BD_TIMEOUT_SECONDS = 10L

data class CommandResult(val exitCode: Int, val stdout: String, val stderr: String)

fun interface CommandRunner { fun run(args: List<String>): CommandResult }

internal fun <T> withinLimit(
    what: String,
    seconds: Long,
    onTimeout: () -> Unit,
    block: () -> T,
): T {
    val value = AtomicReference<Any?>()
    val failure = AtomicReference<Throwable?>()
    val worker = Thread {
        try {
            value.set(block())
        } catch (thrown: Throwable) {
            failure.set(thrown)
        }
    }
    worker.isDaemon = true
    worker.start()
    try {
        worker.join(TimeUnit.SECONDS.toMillis(seconds))
    } catch (interrupted: InterruptedException) {
        Thread.currentThread().interrupt()
        runCatching { onTimeout() }
        throw ShadowRefusal("The wait for $what was interrupted. Rerun lanes-shadow.")
    }
    if (worker.isAlive) {
        runCatching { onTimeout() }
        throw ShadowRefusal("$what did not finish within $seconds seconds. Check that it is not waiting for input or a slow answer, then rerun lanes-shadow.")
    }
    failure.get()?.let { throw it }
    @Suppress("UNCHECKED_CAST")
    return value.get() as T
}

private fun descendantsOf(process: Process): List<ProcessHandle> {
    val stream = process.descendants()
    return try {
        stream.toList()
    } finally {
        stream.close()
    }
}

internal fun runProcess(
    args: List<String>,
    timeoutSeconds: Long = SHADOW_BD_TIMEOUT_SECONDS,
): CommandResult {
    val command = args.joinToString(" ")
    val processRef = AtomicReference<Process?>()
    val descendants = ConcurrentLinkedQueue<ProcessHandle>()
    return withinLimit(command, timeoutSeconds, onTimeout = {
        val process = processRef.get()
        if (process != null) {
            runCatching { descendantsOf(process).forEach { handle -> runCatching { handle.destroy() } } }
        }
        descendants.forEach { handle -> runCatching { handle.destroy() } }
        processRef.get()?.let { process -> runCatching { process.destroy() } }
    }) {
        val process =
            try {
                ProcessBuilder(args).start()
            } catch (failure: IOException) {
                throw ShadowRefusal("lanes-shadow could not run `${args.firstOrNull() ?: "the command"}`. Check that it is installed and on PATH, then rerun lanes-shadow.")
            }
        processRef.set(process)
        val stdout = StringBuilder()
        val stderr = StringBuilder()
        val stdoutFailure = mutableListOf<IOException>()
        val stderrFailure = mutableListOf<IOException>()
        val stdoutReader = Thread {
            try {
                process.inputStream.bufferedReader().use { stdout.append(it.readText()) }
            } catch (failure: IOException) {
                stdoutFailure.add(failure)
            }
        }
        stdoutReader.isDaemon = true
        stdoutReader.start()
        val stderrReader = Thread {
            try {
                process.errorStream.bufferedReader().use { stderr.append(it.readText()) }
            } catch (failure: IOException) {
                stderrFailure.add(failure)
            }
        }
        stderrReader.isDaemon = true
        stderrReader.start()
        try {
            while (process.isAlive) {
                descendants.addAll(descendantsOf(process))
                process.waitFor(50, TimeUnit.MILLISECONDS)
            }
            descendants.addAll(descendantsOf(process))
            stdoutReader.join()
            stderrReader.join()
        } catch (failure: InterruptedException) {
            Thread.currentThread().interrupt()
            throw ShadowRefusal("Reading with `${args.firstOrNull()}` was interrupted. Rerun lanes-shadow.")
        }
        if (stdoutFailure.isNotEmpty()) {
            throw ShadowRefusal("lanes-shadow could not read the output of `${args.firstOrNull() ?: "the command"}`. Rerun lanes-shadow.")
        }
        if (stderrFailure.isNotEmpty()) {
            throw ShadowRefusal("lanes-shadow could not read the error output of `${args.firstOrNull() ?: "the command"}`. Rerun lanes-shadow.")
        }
        CommandResult(process.exitValue(), stdout.toString(), stderr.toString())
    }
}

class BdCommandClaimReader(
    private val database: String? = null,
    private val runner: CommandRunner = CommandRunner { args -> runProcess(args) },
) : BdClaimReader {
    override fun openClaims(): List<ShadowClaim> {
        val args = buildList {
            add("bd")
            database?.takeIf { it.isNotBlank() }?.let { add("--db"); add(it) }
            addAll(listOf("list", "--status", "in_progress", "--flat", "--brief", "--json", "--limit", "0"))
        }
        val done = runner.run(args)
        if (done.exitCode != 0) {
            throw ShadowRefusal("bd list failed with exit code ${done.exitCode}: ${done.stderr.trim().ifEmpty { "no output" }}. Check that bd can open the lanes database, then rerun lanes-shadow.")
        }
        val root =
            try {
                SHADOW_MAPPER.readTree(done.stdout)
            } catch (failure: JacksonException) {
                throw ShadowRefusal("bd list returned unreadable output. Run `bd list --status in_progress --flat --brief --json --limit 0` by hand to see what it printed, then rerun lanes-shadow.")
            }
        if (!root.isArray) {
            throw ShadowRefusal("bd list returned a JSON value that is not a list. Run `bd list --status in_progress --flat --brief --json --limit 0` by hand to see what it printed, then rerun lanes-shadow.")
        }
        return root.values().map { item ->
            if (!item.isObject) throw ShadowRefusal("bd list returned a row that is not a JSON object. Run bd list --status in_progress --json by hand, fix the database, then rerun lanes-shadow.")
            val id = textOf(item, "id") ?: "(no id)"
            val leaf = leafOf(item) ?: throw ShadowRefusal("bd list returned the item $id with no leaf number in its id. Run `bd show $id` to check its id, then rerun lanes-shadow.")
            val sandbox = sandboxOf(item) ?: throw ShadowRefusal("The bd claim of leaf $leaf has no sandbox. Set metadata.sandbox or an assignee on bd item $id, then rerun lanes-shadow.")
            ShadowClaim(leaf, sandbox)
        }
    }

    private fun leafOf(item: JsonNode): Int? =
        textOf(item, "id")?.let { KORE_ID.matchEntire(it) }?.groupValues?.get(1)?.toIntOrNull()?.takeIf { it > 0 }

    private fun sandboxOf(item: JsonNode): String? {
        val metadata = item.get("metadata")
        if (metadata != null && metadata.isObject) textOf(metadata, "sandbox")?.let { return it }
        return textOf(item, "assignee")
    }

    companion object {
        private val KORE_ID = Regex("""^kore-(\d+)$""")
    }
}

data class ClaimsHttpAnswer(val status: Int, val body: String)

fun interface ClaimsHttpTransport { fun get(url: String, headers: Map<String, String>): ClaimsHttpAnswer }

private fun requireSecureApiBase(apiBase: String): String {
    val uri = try {
        URI(apiBase)
    } catch (failure: URISyntaxException) {
        throw ShadowRefusal("The option --api value `$apiBase` is not a URL. Pass an https URL, or http://localhost or http://127.0.0.1 for a local API, then rerun lanes-shadow.")
    }
    val scheme = uri.scheme?.lowercase()
    val host = uri.host?.lowercase()
    if (host.isNullOrBlank()) {
        throw ShadowRefusal("The option --api value `$apiBase` is not a URL. Pass an https URL, or http://localhost or http://127.0.0.1 for a local API, then rerun lanes-shadow.")
    }
    val isLocal = host == "localhost" || host == "127.0.0.1"
    if (scheme != "https" && !(isLocal && scheme == "http")) {
        throw ShadowRefusal("The option --api value `$apiBase` is not an https address. The token goes only to an https URL, except http://localhost or http://127.0.0.1 for a local API. Pass an https URL, then rerun lanes-shadow.")
    }
    return apiBase
}

private fun jdkGet(url: String, headers: Map<String, String>, timeoutSeconds: Long = SHADOW_HTTP_TIMEOUT_SECONDS): ClaimsHttpAnswer = withinLimit("the call to the claims API at $url", timeoutSeconds, onTimeout = {}) {
    val builder = HttpRequest.newBuilder(URI.create(url)).GET()
    headers.forEach { (name, value) -> builder.header(name, value) }
    val client = HttpClient.newBuilder().build()
    val response =
        try {
            client.send(builder.build(), HttpResponse.BodyHandlers.ofString())
        } catch (failure: IOException) {
            throw ShadowRefusal("lanes-shadow did not reach the claims API at $url. Check that the API is running and reachable, then rerun lanes-shadow.")
        } catch (failure: InterruptedException) {
            Thread.currentThread().interrupt()
            throw ShadowRefusal("The call to the claims API at $url was interrupted. Rerun lanes-shadow.")
        }
    ClaimsHttpAnswer(response.statusCode(), response.body())
}

class HttpClaimsApiClient(
    private val baseUrl: String,
    private val token: String,
    private val timeoutSeconds: Long = SHADOW_HTTP_TIMEOUT_SECONDS,
    private val transport: ClaimsHttpTransport = ClaimsHttpTransport { url, headers -> jdkGet(url, headers, timeoutSeconds) },
) : ClaimsApiClient {
    init {
        requireSecureApiBase(baseUrl)
    }

    override fun openClaims(): List<ShadowClaim> {
        val url = baseUrl.trimEnd('/') + "/claims?open=true"
        val answer = transport.get(url, mapOf("Authorization" to "Bearer $token", "Accept" to "application/json"))
        if (answer.status !in 200..299) throw refusal(url, answer)
        val root =
            try {
                SHADOW_MAPPER.readTree(answer.body)
            } catch (failure: JacksonException) {
                throw ShadowRefusal("The claims API answered GET /claims?open=true with unreadable JSON. Read the claims API log, fix the cause, then rerun lanes-shadow.")
            }
        val claims = root.get("claims")
        if (claims == null || !claims.isArray) {
            throw ShadowRefusal("The claims API answered GET /claims?open=true with no claims list in the JSON. Read the claims API log, fix the cause, then rerun lanes-shadow.")
        }
        return claims.values().map { claim ->
            val leafNode = claim.get("leaf")
            if (leafNode == null || !leafNode.isIntegralNumber || !leafNode.canConvertToInt() || leafNode.asInt() < 1) {
                throw ShadowRefusal("The claims API answered GET /claims?open=true with a claim that has no valid leaf number. Read the claims API log, fix the cause, then rerun lanes-shadow.")
            }
            val leaf = leafNode.asInt()
            val sandbox = textOf(claim, "sandbox") ?: throw ShadowRefusal("The claims API answered GET /claims?open=true with a claim on leaf $leaf that has no sandbox. Read the claims API log, fix the cause, then rerun lanes-shadow.")
            ShadowClaim(leaf, sandbox)
        }
    }

    private fun refusal(url: String, answer: ClaimsHttpAnswer): ShadowRefusal {
        val node = runCatching { SHADOW_MAPPER.readTree(answer.body) }.getOrNull()
        val code = textOf(node, "code") ?: "unknown"
        val message = textOf(node, "message") ?: "no message"
        val next = textOf(node, "next") ?: "Read the claims API log, fix the cause, then rerun lanes-shadow."
        return ShadowRefusal("The claims API answered status ${answer.status} to GET $url with code $code and message $message. $next")
    }
}

data class ShadowSettings(val apiBase: String, val tokenFile: Path, val bdDatabase: String? = null, val explainedFile: Path? = null)

fun parseShadowArguments(args: List<String>, environment: (String) -> String? = { null }): ShadowSettings {
    var apiBase = environment("LANES_API_BASE")?.takeIf { it.isNotBlank() }
    var tokenFile = environment("LANES_TOKEN_FILE")?.takeIf { it.isNotBlank() }
    var bdDatabase: String? = null
    var explainedFile: Path? = null
    var index = 0
    fun valueOf(option: String): String {
        if (index + 1 >= args.size) throw ShadowRefusal("The option $option has no value. Pass $option followed by its value, then rerun lanes-shadow.")
        index += 1
        return args[index]
    }
    while (index < args.size) {
        when (val option = args[index]) {
            "--api" -> apiBase = valueOf(option)
            "--token-file" -> tokenFile = valueOf(option)
            "--bd" -> bdDatabase = valueOf(option)
            "--explained" -> explainedFile = Path.of(valueOf(option))
            else -> throw ShadowRefusal("No option named `$option` exists for lanes-shadow. Use --api <base-url>, --token-file <path>, --bd <database> and --explained <path>.")
        }
        index += 1
    }
    val api = apiBase?.takeIf { it.isNotBlank() } ?: throw ShadowRefusal("The option --api is missing, so lanes-shadow does not know where the claims API is. Pass --api <base-url> or set LANES_API_BASE, then rerun lanes-shadow.")
    val token = tokenFile?.takeIf { it.isNotBlank() } ?: throw ShadowRefusal("The option --token-file is missing, so lanes-shadow has no token for the claims API. Pass --token-file <path> or set LANES_TOKEN_FILE, then rerun lanes-shadow.")
    requireSecureApiBase(api)
    return ShadowSettings(api, Path.of(token), bdDatabase?.takeIf { it.isNotBlank() }, explainedFile)
}

private fun textOf(node: JsonNode?, name: String): String? {
    val value = node?.get(name) ?: return null
    if (!value.isString) return null
    return value.asString().takeIf { it.isNotBlank() }
}
