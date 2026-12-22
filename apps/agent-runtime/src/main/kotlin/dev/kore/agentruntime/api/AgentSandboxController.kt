package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Visibility
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.SandboxView
import jakarta.servlet.http.HttpServletRequest
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpStatus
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
)

data class SandboxList(val suborg: String, val sandboxes: List<SandboxView>)

private const val REQUEST_KEY_HEADER = "Idempotency-Key"
private val REQUEST_KEY = Regex("[A-Za-z0-9]([-A-Za-z0-9_.]{0,61}[A-Za-z0-9])?")

@RestController
@RequestMapping("/api/v1/agent-sandboxes")
@ConditionalOnProperty(name = ["agent-runtime.api.enabled"], havingValue = "true")
class AgentSandboxController(private val service: SandboxService, private val callers: CallerResolver) {
    @GetMapping
    fun list(@RequestParam(required = false) suborg: String?, request: HttpServletRequest): SandboxList {
        if (suborg.isNullOrBlank()) {
            throw FieldInvalid(
                "suborg",
                "The query parameter suborg is missing. Call GET /api/v1/agent-sandboxes?suborg=<name>.",
            )
        }
        return SandboxList(suborg, Visibility.filter(callers.resolve(request), service.list(suborg)))
    }

    @GetMapping("/{id}")
    fun get(@PathVariable id: String, request: HttpServletRequest): SandboxView =
        Visibility.require(callers.resolve(request), service.get(id))

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun start(
        @RequestBody body: StartRequest,
        @RequestHeader(REQUEST_KEY_HEADER, required = false) requestKey: String?,
    ): SandboxView {
        if (requestKey != null && !REQUEST_KEY.matches(requestKey)) {
            throw FieldInvalid(
                REQUEST_KEY_HEADER,
                "The header $REQUEST_KEY_HEADER is not a valid request key. Send 1 to 63 characters of letters, " +
                    "digits, -, _ and ., that start and end with a letter or a digit.",
            )
        }
        return service.start(
            SandboxRequest(body.suborg, body.lane, body.product, body.idea, body.holder, body.live, requestKey),
        )
    }
}
