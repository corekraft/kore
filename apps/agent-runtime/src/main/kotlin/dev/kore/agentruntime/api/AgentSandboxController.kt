package dev.kore.agentruntime.api

import com.fasterxml.jackson.annotation.JsonInclude
import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.access.Visibility
import dev.kore.agentruntime.consent.ClientCallNotUnderConsent
import dev.kore.agentruntime.consent.ConsentOff
import dev.kore.agentruntime.consent.ConsentWork
import dev.kore.agentruntime.consent.NotAClient
import dev.kore.agentruntime.consent.StateReadsOnlyByClient
import dev.kore.agentruntime.flags.CREDENTIAL_FILTER
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.SUBSTRATE
import dev.kore.agentruntime.flags.TICKET_WORK
import dev.kore.agentruntime.flags.TICKET_WORK_LANES
import dev.kore.agentruntime.flags.TICKET_WORK_PATHS
import dev.kore.agentruntime.flags.START_WITH_WORK
import dev.kore.agentruntime.flags.TICKET_WORK_REPEAT
import dev.kore.agentruntime.flags.WORK_REFUSED_CODES
import dev.kore.agentruntime.sandbox.SandboxFiles
import dev.kore.agentruntime.sandbox.StartFileRefused
import dev.kore.agentruntime.work.SandboxRefusesWork
import dev.kore.agentruntime.work.TicketSources
import dev.kore.agentruntime.work.TicketWork
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.NotMarkedForAPerson
import dev.kore.agentruntime.sandbox.EndedSandbox
import dev.kore.agentruntime.sandbox.Notice
import dev.kore.agentruntime.sandbox.RunCall
import dev.kore.agentruntime.sandbox.RunState
import dev.kore.agentruntime.sandbox.RunStatus
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.sandbox.SandboxView
import dev.kore.agentruntime.shape.WorkloadShape
import dev.kore.agentruntime.undercurrent.SandboxReports
import dev.kore.agentruntime.work.WorkNotStarted
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import java.time.Instant
import java.util.concurrent.locks.ReentrantLock
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

data class StartRequest(
    val suborg: String,
    val lane: String,
    val product: String,
    val idea: String,
    val holder: String,
    val live: Boolean,
    val services: List<String?> = emptyList(),
    val preset: String? = null,
    val shape: WorkloadShape? = null,
    val signIn: Boolean = false,
    val work: Map<String, Any?>? = null,
)

data class SandboxList(
    val suborg: String,
    val sandboxes: List<SandboxView>,
    val notices: List<Notice>,
    val ended: List<EndedSandbox>,
    val archiveNote: String? = null,
)

data class MarkedSandbox(val id: String, val signIn: Boolean, val state: SandboxState)

data class EndedMark(val id: String, val signedOut: Boolean, val endedAt: Instant)

data class OwnerNotices(
    val suborg: String,
    val sandboxes: List<MarkedSandbox>,
    val notices: List<Notice>,
    val ended: List<EndedMark>,
)

data class CommandRequest(val command: String)

data class SandboxRunState(val id: String, val runState: RunState, val runVersion: Long)

data class WorkAnswer(
    val ticket: Int,
    val state: String,
    val code: String?,
    val digest: String?,
    @JsonInclude(JsonInclude.Include.NON_NULL) val path: String? = null,
)

data class RunCallRequest(val requestId: String? = null, val runVersion: Long? = null)

private class NamedClient(val consent: ConsentWork, val client: Caller)

class PersonNotAllowed : RuntimeException(
    "The token is of a person. A person only reads a marked agent sandbox by its id and opens its terminal. " +
        "Send each other call with the token of an agent client.",
)

class PersonRefused(reason: String) : RuntimeException(reason)

class NotTheHolder(id: String) :
    RuntimeException(
        "Only the holder of the agent sandbox $id runs commands and opens terminals in it. " +
            "Ask the holder, or start an agent sandbox that you hold.",
    )

private const val REQUEST_KEY_HEADER = "Idempotency-Key"
private const val MISSING_REQUEST_ID = "The field requestId is missing or empty. Send a new requestId for each call, such as a UUID."
private const val SOCKET_KEY_HEADER = "Sec-WebSocket-Key"
private const val FLAG_OFF =
    "blocked: a marked agent sandbox would keep its records unfiltered, because an archive or results adapter is set " +
        "and the flag agent-runtime.credential-filter is off for this suborg. " +
        "Ask the owner of agent-runtime to turn the flag on, then send the start again."
private const val NO_FILTER =
    "blocked: a marked agent sandbox would keep its records unmasked, because an archive or results adapter is set " +
        "and this service has no credential filter. No flag opens this start. " +
        "Ask the owner of agent-runtime to change the service, then send the start again."
private val SOCKET_KEY = Regex("[A-Za-z0-9+/]{22}==")
private val TERMINAL_NAME = Regex("[A-Za-z0-9][A-Za-z0-9_-]{0,62}")
private val LABEL_VALUE = Regex("[A-Za-z0-9]([-A-Za-z0-9_.]{0,61}[A-Za-z0-9])?")
private val SHA256 = Regex("[0-9a-f]{64}")

private fun HttpServletRequest.lists(header: String, token: String) =
    getHeaders(header).asSequence().flatMap { it.split(',') }.any { it.trim().equals(token, ignoreCase = true) }

private fun requireWebSocket(request: HttpServletRequest, key: String?): String {
    val wrong = when {
        !request.lists("Upgrade", "websocket") -> "Upgrade"
        !request.lists("Connection", "upgrade") -> "Connection"
        request.getHeader("Sec-WebSocket-Version") != "13" -> "Sec-WebSocket-Version"
        key == null || !SOCKET_KEY.matches(key) -> SOCKET_KEY_HEADER
        else -> return requireNotNull(key)
    }
    throw FieldInvalid(
        wrong,
        "This path opens a terminal over a websocket, and the header $wrong is missing or wrong. Send a " +
            "websocket upgrade request: Upgrade: websocket, Connection: Upgrade, Sec-WebSocket-Version: 13 " +
            "and $SOCKET_KEY_HEADER.",
    )
}

@RestController
@RequestMapping("/api/v1/agent-sandboxes")
class AgentSandboxController(
    private val service: SandboxService,
    private val callers: CallerResolver,
    private val flags: FlagSource,
    private val tickets: TicketWork? = null,
    private val reports: SandboxReports? = null,
    private val consent: ConsentWork? = null,
    private val sources: TicketSources? = null,
) {
    private val workLocks = Array(64) { ReentrantLock() }

    private fun <T> withWorkLock(id: String, action: () -> T): T {
        val lock = workLocks[Math.floorMod(id.hashCode(), workLocks.size)]
        lock.lock()
        try {
            return action()
        } finally {
            lock.unlock()
        }
    }

    @GetMapping
    fun list(@RequestParam(required = false) suborg: String?, request: HttpServletRequest): SandboxList {
        refuseNamedClientOtherCall(request)
        if (suborg.isNullOrBlank()) {
            throw FieldInvalid(
                "suborg",
                "The query parameter suborg is missing. Call GET /api/v1/agent-sandboxes?suborg=<name>.",
            )
        }
        requireLabelValue("suborg", suborg)
        val caller = callers.resolve(request)
        val notices = service.notices(suborg) { holder, id -> Visibility.canSee(caller, suborg, holder, id) }
        val ended = service.ended(suborg).filter { Visibility.canSee(caller, suborg, it.holder, it.id) }
        val sandboxes = Visibility.filter(caller, service.list(suborg))
        return SandboxList(suborg, sandboxes, notices, ended, service.archiveNote)
    }

    @GetMapping("/owner-notices")
    fun ownerNotices(request: HttpServletRequest): OwnerNotices {
        refuseNamedClientOtherCall(request)
        val suborg = callers.resolve(request).suborg
        return OwnerNotices(
            suborg,
            service.list(suborg).filter { it.signIn }.map { MarkedSandbox(it.id, it.signIn, it.state) },
            service.notices(suborg),
            service.ended(suborg).map { EndedMark(it.id, it.signedOut, it.endedAt) },
        )
    }

    @GetMapping("/{id}")
    fun get(@PathVariable id: String, request: HttpServletRequest): SandboxView {
        refuseNamedClientOtherCall(request)
        return if (isThePerson(request)) marked(id) else seen(id, request)
    }

    @DeleteMapping("/{id}")
    fun stop(@PathVariable id: String, request: HttpServletRequest): SandboxView {
        refuseNamedClientOtherCall(request)
        seen(id, request)
        return service.stop(id)
    }

    @PostMapping("/{id}/suspend")
    fun suspend(
        @PathVariable id: String,
        @RequestBody(required = false) body: RunCallRequest?,
        request: HttpServletRequest,
    ): SandboxRunState {
        refuseNamedClientOtherCall(request)
        seen(id, request)
        val call = body?.toRunCall() ?: run {
            service.checkSuspend(id)
            throw FieldInvalid("body", NOT_A_RUN_CALL)
        }
        return runStateOf(service.suspend(id, call))
    }

    @PostMapping("/{id}/resume")
    fun resume(
        @PathVariable id: String,
        @RequestBody(required = false) body: RunCallRequest?,
        request: HttpServletRequest,
    ): SandboxRunState {
        refuseNamedClientOtherCall(request)
        seen(id, request)
        val call = body?.toRunCall() ?: run {
            service.checkResume(id)
            throw FieldInvalid("body", NOT_A_RUN_CALL)
        }
        return runStateOf(service.resume(id, call))
    }

    private fun runStateOf(status: RunStatus) = SandboxRunState(status.id, status.runState, status.runVersion)

    private fun RunCallRequest.toRunCall(): RunCall = RunCall(
        requestId?.takeIf { it.isNotBlank() } ?: throw FieldInvalid("requestId", MISSING_REQUEST_ID),
        runVersion ?: throw FieldInvalid("runVersion", "The field runVersion is missing. Send the runVersion that get gives."),
    )

    @PostMapping("/{id}/commands")
    fun run(
        @PathVariable id: String,
        @RequestBody body: CommandRequest,
        request: HttpServletRequest,
    ): CommandResult {
        refuseNamedClientOtherCall(request)
        requireHolder(id, request)
        if (body.command.isBlank()) {
            throw FieldInvalid("command", "The field command is empty. Send a shell command, such as uname -a.")
        }
        return service.runCommand(id, body.command)
    }

    @GetMapping("/{id}/terminal")
    fun terminal(
        @PathVariable id: String,
        @RequestParam(defaultValue = "main") name: String,
        @RequestParam(defaultValue = "24") rows: Int,
        @RequestParam(defaultValue = "80") cols: Int,
        @RequestHeader(SOCKET_KEY_HEADER, required = false) key: String?,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        refuseNamedClientOtherCall(request)
        val person = isThePerson(request)
        if (!person) requireHolder(id, request)
        if (!LABEL_VALUE.matches(id)) throw SandboxNotFound(id, person)
        val socketKey = requireWebSocket(request, key)
        if (!TERMINAL_NAME.matches(name)) {
            throw FieldInvalid(
                "name",
                "The query parameter name is not valid. Send a name of 1 to 63 letters, digits, - and _ " +
                    "that starts with a letter or a digit.",
            )
        }
        val terminal =
            if (person) {
                service.openPersonTerminal(id, name, socketKey, rows, cols)
            } else {
                service.openTerminal(id, name, socketKey, rows, cols)
            }
        runCatching {
            response.status = HttpServletResponse.SC_SWITCHING_PROTOCOLS
            response.setHeader("Upgrade", "websocket")
            response.setHeader("Connection", "Upgrade")
            response.setHeader("Sec-WebSocket-Accept", terminal.accept)
            request.upgrade(TerminalUpgrade::class.java).carry(terminal, "terminal $name of the agent sandbox $id")
        }.onFailure { terminal.close() }.getOrThrow()
    }

    private fun requireHolder(id: String, request: HttpServletRequest): SandboxView {
        val caller = callers.resolve(request)
        val sandbox = visible(id, caller)
        if (sandbox.holder != caller.id) {
            service.requireUnmarked(sandbox)
            throw NotTheHolder(id)
        }
        return sandbox
    }

    @PostMapping("/{id}/work")
    fun work(
        @PathVariable id: String,
        @RequestBody(required = false) body: Map<String, Any?>?,
        @RequestHeader(REQUEST_KEY_HEADER, required = false) requestKey: String?,
        request: HttpServletRequest,
    ): WorkAnswer {
        namedClient(request)?.let { return giveUnderConsent(it, id, body, requestKey) }
        if (!isThePerson(request)) {
            if (consent != null) throw NotAClient()
            val sandbox = requireHolder(id, request)
            service.requireUnmarked(sandbox)
            throw NotMarkedForAPerson(id)
        }
        if (!LABEL_VALUE.matches(id)) throw SandboxNotFound(id, person = true)
        val sandbox = service.get(id, person = true)
        if (!ticketWorkOn(sandbox.suborg)) throw WorkOff()
        if (!sandbox.signIn || sandbox.state != SandboxState.HELD) throw SandboxRefusesWork()
        val ticket = ticketOf(body)
        val source = tickets ?: throw WorkOff()
        service.countAsWork(id)
        val status = withWorkLock(id) {
            val called = source.call(id, ticket, ticketPathsOn(sandbox.suborg), ticketRepeatOn(sandbox.suborg), ticketRefusedCodesOn(sandbox.suborg))
            reports?.workChanged(sandbox.suborg, id, sandbox.product, sandbox.lane, sandbox.idea, called)
            called
        }
        return WorkAnswer(status.ticket, status.state.name.lowercase(), status.code, status.digest, status.path)
    }

    @GetMapping("/{id}/work")
    fun workState(
        @PathVariable id: String,
        @RequestParam(required = false) ticket: Int?,
        request: HttpServletRequest,
    ): WorkAnswer {
        val named = namedClient(request) ?: throw StateReadsOnlyByClient(id)
        requireConsentOn(named.client.suborg)
        val sandbox = namedSandbox(named.consent, id)
        if (!ticketWorkOn(sandbox.suborg)) throw WorkOff()
        val source = tickets ?: throw WorkOff()
        val number = ticket ?: throw FieldInvalid(
            "ticket",
            "The query parameter ticket is missing. Call GET /api/v1/agent-sandboxes/<id>/work?ticket=<number>, such as ?ticket=1234.",
        )
        named.consent.requireGiven(number, heldBySandbox = source.currentTicket(id) == number)
        val status = source.state(id, number)
        return WorkAnswer(status.ticket, status.state.name.lowercase(), status.code, status.digest, status.path)
    }

    @GetMapping("/{id}/work/result")
    fun workResult(
        @PathVariable id: String,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        namedClient(request)?.let { return resultUnderConsent(it, id, response) }
        if (!isThePerson(request)) {
            if (consent != null) throw NotAClient()
            val sandbox = requireHolder(id, request)
            service.requireUnmarked(sandbox)
            throw NotMarkedForAPerson(id)
        }
        if (!LABEL_VALUE.matches(id)) throw SandboxNotFound(id, person = true)
        val sandbox = service.get(id, person = true)
        if (!ticketWorkOn(sandbox.suborg)) throw WorkOff()
        if (!sandbox.signIn || sandbox.state != SandboxState.HELD) throw SandboxRefusesWork()
        val source = tickets ?: throw WorkOff()
        val result = source.resultBytes(id)
        response.contentType = "application/json"
        response.outputStream.write(result)
        response.outputStream.flush()
    }

    private fun namedClient(request: HttpServletRequest): NamedClient? {
        val consent = consent ?: return null
        if (isThePerson(request)) return null
        val client = callers.resolve(request)
        return if (consent.names(client.id)) NamedClient(consent, client) else null
    }

    private fun giveUnderConsent(
        named: NamedClient,
        id: String,
        body: Map<String, Any?>?,
        requestKey: String?,
    ): WorkAnswer {
        requireConsentOn(named.client.suborg)
        val ticket = ticketOf(body, extra = setOf("sha256"))
        val sum = sumOf(body)
        val key = requestKey ?: throw FieldInvalid(
            REQUEST_KEY_HEADER,
            "The header $REQUEST_KEY_HEADER is missing. Send a new key for each new ticket, and the same key to repeat a give.",
        )
        val sandbox = namedSandbox(named.consent, id)
        if (!ticketWorkOn(sandbox.suborg)) throw WorkOff()
        if (!sandbox.signIn || sandbox.state != SandboxState.HELD) throw SandboxRefusesWork()
        val source = tickets ?: throw WorkOff()
        val status = withWorkLock(id) {
            val given = named.consent.give(key, named.client.id, ticket, sum) { hook, admit ->
                source.call(id, ticket, ticketPathsOn(sandbox.suborg), ticketRepeatOn(sandbox.suborg), ticketRefusedCodesOn(sandbox.suborg), admit) {
                    service.countAsWork(id)
                    hook()
                }
            }
            reports?.workChanged(sandbox.suborg, id, sandbox.product, sandbox.lane, sandbox.idea, given)
            given
        }
        return WorkAnswer(status.ticket, status.state.name.lowercase(), status.code, status.digest, status.path)
    }

    private fun resultUnderConsent(named: NamedClient, id: String, response: HttpServletResponse) {
        requireConsentOn(named.client.suborg)
        val sandbox = namedSandbox(named.consent, id)
        if (!ticketWorkOn(sandbox.suborg)) throw WorkOff()
        val source = tickets ?: throw WorkOff()
        val result = source.resultBytes(id) { ticket -> named.consent.requireGiven(ticket, heldBySandbox = true) }
        response.contentType = "application/json"
        response.outputStream.write(result)
        response.outputStream.flush()
    }

    private fun refuseNamedClientOtherCall(request: HttpServletRequest) {
        if (consent == null || isThePerson(request)) return
        val client = callers.resolve(request)
        if (consent.names(client.id)) throw ClientCallNotUnderConsent()
    }

    private fun namedSandbox(consent: ConsentWork, id: String): SandboxView {
        consent.requireRunning()
        if (!LABEL_VALUE.matches(id)) throw SandboxNotFound(id, person = true)
        consent.requireSandbox(id)
        val sandbox = service.get(id, person = true)
        consent.requireHolder(id, sandbox.holder)
        return sandbox
    }

    private fun requireConsentOn(suborg: String) {
        val consentOn = runCatching { flags.isOn(TICKET_WORK_LANES, suborg) }.getOrDefault(false)
        if (!consentOn) throw ConsentOff()
    }

    private fun startWithWorkOn(suborg: String): Boolean =
        runCatching { flags.isOn(START_WITH_WORK, suborg) }.getOrDefault(false)

    private fun filesOf(work: StartWork): SandboxFiles {
        val source = sources
            ?: throw FieldInvalid(
                "work",
                "The service cannot read tickets, so no agent sandbox starts with work. Send the start without work.",
            )
        val ticket = source.read(work.ticket)
        try {
            return SandboxFiles("${ticket.title}\n\n${ticket.body}", work.brief, work.state)
        } catch (refused: StartFileRefused) {
            throw FieldInvalid(refused.field, refused.message.orEmpty())
        }
    }

    @PostMapping("/{id}/work/close")
    fun closeWork(
        @PathVariable id: String,
        @RequestBody(required = false) body: Map<String, Any?>?,
        request: HttpServletRequest,
    ): WorkAnswer {
        refuseNamedClientOtherCall(request)
        val sandbox = requireCloser(id, request)
        val ticket = ticketOf(body)
        val source = tickets ?: throw WorkOff()
        val status = withWorkLock(id) {
            val closed = source.close(id, ticket, ticketPathsOn(sandbox.suborg))
            if (closed.ticket == source.currentTicket(id)) {
                reports?.workChanged(sandbox.suborg, id, sandbox.product, sandbox.lane, sandbox.idea, closed)
            }
            closed
        }
        return WorkAnswer(status.ticket, status.state.name.lowercase(), status.code, status.digest)
    }

    private fun requireCloser(id: String, request: HttpServletRequest): SandboxView {
        if (!isThePerson(request)) {
            val sandbox = requireHolder(id, request)
            service.requireUnmarked(sandbox)
            throw NotMarkedForAPerson(id)
        }
        if (!LABEL_VALUE.matches(id)) throw SandboxNotFound(id, person = true)
        val sandbox = service.get(id, person = true)
        if (!ticketWorkOn(sandbox.suborg)) throw WorkOff()
        if (!ticketRepeatOn(sandbox.suborg)) throw WorkCloseOff()
        if (!sandbox.signIn || sandbox.state != SandboxState.HELD) throw SandboxRefusesWork()
        return sandbox
    }

    private fun ticketWorkOn(suborg: String): Boolean =
        runCatching { flags.isOn(TICKET_WORK, suborg) }.getOrDefault(false)

    private fun ticketPathsOn(suborg: String): Boolean =
        runCatching { flags.isOn(TICKET_WORK_PATHS, suborg) }.getOrDefault(false)

    private fun ticketRepeatOn(suborg: String): Boolean =
        runCatching { flags.isOn(TICKET_WORK_REPEAT, suborg) }.getOrDefault(false)

    private fun ticketRefusedCodesOn(suborg: String): Boolean =
        runCatching { flags.isOn(WORK_REFUSED_CODES, suborg) }.getOrDefault(false)

    private fun sumOf(body: Map<String, Any?>?): String {
        val sum = body?.get("sha256")
        if (sum !is String || !SHA256.matches(sum)) {
            throw FieldInvalid(
                "sha256",
                "The field sha256 is missing or not a lower-case hexadecimal SHA-256. Send the SHA-256 of the title, one newline " +
                    "and the body of the ticket, such as {\"ticket\": 1234, \"sha256\": \"<64 lower-case hex characters>\"}.",
            )
        }
        return sum
    }

    private fun ticketOf(body: Map<String, Any?>?, extra: Set<String> = emptySet()): Int {
        if (body == null) {
            throw FieldInvalid("body", "The body is missing. Send a JSON object with the field ticket, such as {\"ticket\": 1234}.")
        }
        val allowed = listOf("ticket") + extra
        body.keys.firstOrNull { it !in allowed }?.let { field ->
            val examples = mapOf("ticket" to "1234", "sha256" to "\"<64 lower-case hex characters>\"")
            val fields = if (allowed.size == 1) "field" else "fields"
            val example = allowed.joinToString(", ") { "\"$it\": ${examples.getValue(it)}" }
            throw FieldInvalid(
                field,
                "The body holds the field $field, which this route does not take. " +
                    "Send only the $fields ${allowed.joinToString(" and ")}, such as {$example}.",
            )
        }
        val ticket = body["ticket"]
        if (ticket !is Int || ticket < 1) {
            throw FieldInvalid(
                "ticket",
                "The field ticket is missing or not a positive whole number. Send a whole number from 1 up, " +
                    "such as {\"ticket\": 1234}.",
            )
        }
        return ticket
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun start(
        @RequestBody body: StartRequest,
        @RequestHeader(REQUEST_KEY_HEADER, required = false) requestKey: String?,
        request: HttpServletRequest,
    ): SandboxView {
        refuseNamedClientOtherCall(request)
        val caller = callers.resolve(request)
        if (requestKey == null) {
            throw FieldInvalid(
                REQUEST_KEY_HEADER,
                "The header $REQUEST_KEY_HEADER is missing. Send a new key for each new agent sandbox, " +
                    "and the same key to repeat a start.",
            )
        }
        requireLabelValue("suborg", body.suborg)
        requireLabelValue("lane", body.lane)
        requireLabelValue("product", body.product)
        requireLabelValue("idea", body.idea)
        requireLabelValue(REQUEST_KEY_HEADER, requestKey)
        val services = body.services.filterNotNull()
        if (services.size != body.services.size) {
            throw FieldInvalid(
                "services",
                "The list services holds a null. Send only names of services, such as postgresql, " +
                    "or leave services out.",
            )
        }
        if (body.suborg != caller.suborg) {
            throw FieldInvalid(
                "suborg",
                "The caller is in the suborg ${caller.suborg}, not ${body.suborg}. Send ${caller.suborg} as suborg.",
            )
        }
        if (body.holder != caller.id) throw HolderForbidden(body.holder, caller.id)
        val work = body.work?.let { raw ->
            if (body.signIn) {
                throw FieldInvalid(
                    "work",
                    "The start takes work only with signIn false. A marked agent sandbox takes its ticket through " +
                        "POST /{id}/work. Send the start with signIn false, or leave work out.",
                )
            }
            StartWork.of(raw)
        }
        val result = service.startReporting(
            SandboxRequest(
                body.suborg,
                body.lane,
                body.product,
                body.idea,
                body.holder,
                body.live,
                requestKey,
                services,
                body.preset,
                body.shape,
                body.signIn,
            ),
            compareFields = { ticketWorkOn(body.suborg) },
            canSee = { Visibility.canSee(caller, it) },
            readFiles = { work?.let { filesOf(it) } },
            requireStartsOn = {
                if (!flags.isOn(SANDBOX_API, caller.id)) throw StartsOff()
                if (!service.servesStarts) {
                    throw StartsOff(
                        SUBSTRATE,
                        "The flag $SUBSTRATE was off when the service started, so no agent sandbox starts. " +
                            "Ask the owner of agent-runtime to turn it on and restart the service.",
                    )
                }
                if (work != null && !startWithWorkOn(body.suborg)) {
                    throw FieldInvalid(
                        "work",
                        "The flag $START_WITH_WORK is off, so a start with work is refused and no agent sandbox starts. " +
                            "Send the start without work, or ask the owner of agent-runtime to turn the flag on, then send the start again.",
                    )
                }
                if (body.signIn && service.archiveOrResultsSet) {
                    if (!service.filterWired) throw SandboxActionUnavailable(NO_FILTER)
                    if (!flags.isOn(CREDENTIAL_FILTER, body.suborg)) throw SandboxActionUnavailable(FLAG_OFF)
                }
            },
        )
        if (result.replayed && !Visibility.canSee(caller, result.view)) throw RequestKeyHidden()
        return result.view
    }

    private fun seen(id: String, request: HttpServletRequest): SandboxView =
        visible(id, callers.resolve(request))

    private fun isThePerson(request: HttpServletRequest): Boolean =
        callers.isPerson(request).also { if (it) request.nameThePerson() }

    private fun marked(id: String): SandboxView {
        if (!LABEL_VALUE.matches(id)) throw SandboxNotFound(id, person = true)
        return service.get(id, person = true).also { if (!it.signIn) throw NotMarkedForAPerson(id) }
    }

    private fun visible(id: String, caller: Caller): SandboxView {
        if (!LABEL_VALUE.matches(id)) throw SandboxNotFound(id)
        return service.get(id) { Visibility.require(caller, it) }
    }

    private fun requireLabelValue(field: String, value: String) {
        if (!LABEL_VALUE.matches(value)) {
            throw FieldInvalid(
                field,
                "The value of $field is not valid. Send 1 to 63 characters of letters, digits, -, _ and ., " +
                    "that start and end with a letter or a digit.",
            )
        }
    }
}
