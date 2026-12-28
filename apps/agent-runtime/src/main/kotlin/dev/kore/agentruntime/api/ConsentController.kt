package dev.kore.agentruntime.api

import dev.kore.agentruntime.consent.ConsentRefused
import dev.kore.agentruntime.consent.ConsentWork
import jakarta.servlet.http.HttpServletRequest
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

data class ConsentStopAnswer(val number: Int, val state: String)

private const val NOT_THE_CONSENT_PERSON =
    "Only the person who gave the consent can stop it. Sign in as that person with the client of the person, " +
        "then send the stop call again."
private const val NO_CONSENT_TO_STOP =
    "No consent is configured, so there is no consent to stop. Ask the owner of agent-runtime to set the consent file."

@RestController
@RequestMapping("/api/v1/consents")
class ConsentController(
    private val callers: CallerResolver,
    private val consent: ConsentWork? = null,
) {
    @PostMapping("/{number}/stop")
    fun stop(@PathVariable number: Int, request: HttpServletRequest): ConsentStopAnswer {
        if (!callers.isPerson(request)) {
            callers.resolve(request)
            throw ConsentRefused(NOT_THE_CONSENT_PERSON)
        }
        val work = consent ?: throw ConsentRefused(NO_CONSENT_TO_STOP)
        work.stop(number)
        return ConsentStopAnswer(number, "stopped")
    }
}
