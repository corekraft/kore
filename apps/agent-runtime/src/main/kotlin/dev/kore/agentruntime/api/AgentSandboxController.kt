package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Visibility
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.EndedSandbox
import dev.kore.agentruntime.sandbox.Notice
import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.sandbox.SandboxView
import dev.kore.agentruntime.shape.WorkloadShape
import jakarta.servlet.http.HttpServletRequest
import java.time.Instant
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
)

data class SandboxList(
    val suborg: String,
    val sandboxes: List<SandboxView>,
    val notices: List<Notice>,
    val ended: List<EndedSandbox>,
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

data class SandboxRunState(val id: String, val runState: String)

class NotTheHolder(id: String) :
    RuntimeException(
        "Only the holder of the agent sandbox $id runs commands in it. " +
            "Ask the holder to run the command, or start an agent sandbox that you hold.",
    )

private const val REQUEST_KEY_HEADER = "Idempotency-Key"
private val LABEL_VALUE = Regex("[A-Za-z0-9]([-A-Za-z0-9_.]{0,61}[A-Za-z0-9])?")

@RestController
@RequestMapping("/api/v1/agent-sandboxes")
class AgentSandboxController(
    private val service: SandboxService,
    private val callers: CallerResolver,
    private val flags: FlagSource,
) {
    @GetMapping
    fun list(@RequestParam(required = false) suborg: String?, request: HttpServletRequest): SandboxList {
        val named = required(suborg)
        val caller = callers.resolve(request)
        val notices = service.notices(named) { holder, id -> Visibility.canSee(caller, named, holder, id) }
        val ended = service.ended(named).filter { Visibility.canSee(caller, named, it.holder, it.id) }
        return SandboxList(named, Visibility.filter(caller, service.list(named)), notices, ended)
    }

    @GetMapping("/owner-notices")
    fun ownerNotices(@RequestParam(required = false) suborg: String?, request: HttpServletRequest): OwnerNotices {
        val named = required(suborg)
        if (callers.resolve(request).suborg != named) return OwnerNotices(named, emptyList(), emptyList(), emptyList())
        return OwnerNotices(
            named,
            service.list(named).filter { it.signIn }.map { MarkedSandbox(it.id, it.signIn, it.state) },
            service.notices(named),
            service.ended(named).map { EndedMark(it.id, it.signedOut, it.endedAt) },
        )
    }

    private fun required(suborg: String?): String {
        if (suborg.isNullOrBlank()) {
            throw FieldInvalid(
                "suborg",
                "The query parameter suborg is missing. Call GET /api/v1/agent-sandboxes?suborg=<name>.",
            )
        }
        requireLabelValue("suborg", suborg)
        return suborg
    }

    @GetMapping("/{id}")
    fun get(@PathVariable id: String, request: HttpServletRequest): SandboxView {
        if (!LABEL_VALUE.matches(id)) throw SandboxNotFound(id)
        val caller = callers.resolve(request)
        return service.get(id) { Visibility.require(caller, it) }
    }

    @DeleteMapping("/{id}")
    fun stop(@PathVariable id: String, request: HttpServletRequest): SandboxView {
        get(id, request)
        return service.stop(id)
    }

    @PostMapping("/{id}/suspend")
    fun suspend(@PathVariable id: String, request: HttpServletRequest): SandboxRunState {
        get(id, request)
        service.suspend(id)
        return SandboxRunState(id, "SUSPENDED")
    }

    @PostMapping("/{id}/resume")
    fun resume(@PathVariable id: String, request: HttpServletRequest): SandboxRunState {
        get(id, request)
        service.resume(id)
        return SandboxRunState(id, "RUNNING")
    }

    @PostMapping("/{id}/commands")
    fun run(
        @PathVariable id: String,
        @RequestBody body: CommandRequest,
        request: HttpServletRequest,
    ): CommandResult {
        if (get(id, request).holder != callers.resolve(request).id) throw NotTheHolder(id)
        if (body.command.isBlank()) {
            throw FieldInvalid("command", "The field command is empty. Send a shell command, such as uname -a.")
        }
        return service.runCommand(id, body.command)
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun start(
        @RequestBody body: StartRequest,
        @RequestHeader(REQUEST_KEY_HEADER, required = false) requestKey: String?,
        request: HttpServletRequest,
    ): SandboxView {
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
        ) { if (!flags.isOn(SANDBOX_API, caller.id)) throw StartsOff() }
        if (result.replayed && !Visibility.canSee(caller, result.view)) throw RequestKeyHidden()
        return result.view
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
