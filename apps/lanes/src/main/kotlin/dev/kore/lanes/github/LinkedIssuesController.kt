package dev.kore.lanes.github

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

data class LinkedIssuesAnswer(val pullRequests: List<LinkedPullRequestAnswer>)

@RestController
class LinkedIssuesController(
    private val port: GitHubPort,
    private val gate: BearerGate,
    private val flags: FlagSource,
) {
    @GetMapping(PATH)
    fun list(
        @RequestParam(required = false) product: String?,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, READ_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        return when (val result = port.openPullRequests()) {
            is GitHubResult.Done ->
                ResponseEntity.ok(LinkedIssuesAnswer(LinkedPullRequests(product).answer(result.value)))
            is GitHubResult.Refused ->
                ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(
                    ErrorBody(
                        code = result.code,
                        message = result.message,
                        next = nextStepOf(result.code),
                    ),
                )
        }
    }

    private fun nextStepOf(code: String): String =
        when (code) {
            "credential-absent" -> "Set the credential lanes-github, restart the service, then call this route again."
            else -> "Read the pull requests on GitHub until Lanes reads them, then call this route again."
        }

    companion object {
        const val PATH = "/pull-requests/linked-issues"
        const val FLAG = "lanes-claims"
        const val READ_SCOPE = "read"
    }
}
