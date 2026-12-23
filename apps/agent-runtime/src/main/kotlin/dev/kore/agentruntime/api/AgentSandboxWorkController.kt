package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Visibility
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.result.TicketCalls
import dev.kore.agentruntime.result.WorkView
import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxService
import jakarta.servlet.http.HttpServletRequest
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

data class WorkRequest(val ticket: Int)

class NotTheHolderOfWork(id: String) :
    RuntimeException(
        "Only the holder of the agent sandbox $id gives it a ticket. " +
            "Ask the holder to send the number, or start an agent sandbox that you hold.",
    )

class WorkOff :
    RuntimeException(
        "The flag $SANDBOX_API is off for this caller, so no ticket starts. " +
            "Ask the owner of agent-runtime to turn the flag on.",
    )

@RestController
@RequestMapping("/api/v1/agent-sandboxes")
class AgentSandboxWorkController(
    private val service: SandboxService,
    private val callers: CallerResolver,
    private val flags: FlagSource,
    private val work: TicketCalls,
) {
    @PostMapping("/{id}/work")
    fun give(
        @PathVariable id: String,
        @RequestBody body: WorkRequest,
        @RequestHeader(REQUEST_KEY_HEADER, required = false) requestKey: String?,
        request: HttpServletRequest,
    ): WorkView {
        if (!LABEL_VALUE.matches(id)) throw SandboxNotFound(id)
        val caller = callers.resolve(request)
        val sandbox = service.get(id) { Visibility.require(caller, it) }
        if (sandbox.holder != caller.id) throw NotTheHolderOfWork(id)
        if (!flags.isOn(SANDBOX_API, caller.id)) throw WorkOff()
        if (body.ticket < 1) {
            throw FieldInvalid("ticket", "The field ticket is not a ticket number. Send a number above zero.")
        }
        if (requestKey != null && !LABEL_VALUE.matches(requestKey)) {
            throw FieldInvalid(
                REQUEST_KEY_HEADER,
                "The value of $REQUEST_KEY_HEADER is not valid. Send 1 to 63 characters of letters, digits, " +
                    "-, _ and ., that start and end with a letter or a digit.",
            )
        }
        return work.give(sandbox, body.ticket, requestKey)
    }
}
