package dev.kore.lanes.wayfinder.intake

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.IssueView
import dev.kore.lanes.github.githubRefusalBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.WayfinderController
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Component
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

data class IntakeIssue(
    val number: Int,
    val title: String,
    val text: String,
    val authorLogin: String?,
    val authorType: String?,
)

@Component
class ReadIssue(private val port: GitHubPort) {
    fun read(number: Int): GitHubResult<IntakeIssue> =
        when (val result = port.issue(number)) {
            is GitHubResult.Done -> GitHubResult.Done(intakeOf(number, result.value))
            is GitHubResult.Refused -> result
        }

    private fun intakeOf(number: Int, view: IssueView) =
        IntakeIssue(
            number = number,
            title = view.title,
            text = view.text,
            authorLogin = view.authorLogin,
            authorType = view.authorType,
        )
}

@RestController
class ReadIssueController(
    private val gate: BearerGate,
    private val flags: FlagSource,
    private val reader: ReadIssue,
) {
    @GetMapping(PATH)
    fun read(
        @PathVariable issue: Int,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, READ_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        return when (val result = reader.read(issue)) {
            is GitHubResult.Done -> ResponseEntity.ok(result.value)
            is GitHubResult.Refused ->
                ResponseEntity.status(statusOf(result.code))
                    .body(githubRefusalBody(result, leafNext = ::issueNextStep))
        }
    }

    private fun statusOf(code: String): HttpStatus =
        if (code == "issue-not-found") HttpStatus.NOT_FOUND else HttpStatus.SERVICE_UNAVAILABLE

    companion object {
        const val PATH = "/wayfinder/intake/{issue}"
        const val FLAG = WayfinderController.FLAG
        const val READ_SCOPE = WayfinderController.READ_SCOPE
    }
}

fun issueNextStep(issue: Int?): String =
    if (issue == null) {
        "Check the issue number on GitHub, then call this route again with the number of an issue that exists."
    } else {
        "GitHub has no issue $issue. Check the issue number on GitHub, then call this route again with the number of an issue that exists."
    }
