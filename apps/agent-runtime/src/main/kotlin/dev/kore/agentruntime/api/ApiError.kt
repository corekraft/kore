package dev.kore.agentruntime.api

import dev.kore.agentruntime.consent.ConsentRefused
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.TICKET_WORK
import dev.kore.agentruntime.flags.TICKET_WORK_REPEAT
import dev.kore.agentruntime.work.OwnerLoginNotSet
import dev.kore.agentruntime.work.RelayFailed
import dev.kore.agentruntime.work.SandboxRefusesWork
import dev.kore.agentruntime.work.SecretInResult
import dev.kore.agentruntime.work.SourceTooLarge
import dev.kore.agentruntime.work.SourceUnreadable
import dev.kore.agentruntime.work.TicketNotUsable
import dev.kore.agentruntime.work.WorkBusy
import dev.kore.agentruntime.work.WorkFilesRefused
import dev.kore.agentruntime.work.WorkOtherTicket
import dev.kore.agentruntime.work.WorkResultTaken
import dev.kore.agentruntime.work.WorkResultUntaken
import dev.kore.agentruntime.work.WorkRuns
import dev.kore.agentruntime.work.WorkTicketTaken
import dev.kore.agentruntime.work.WorkNoResult
import dev.kore.agentruntime.work.WorkNotHeld
import dev.kore.agentruntime.work.WorkNotStarted
import dev.kore.agentruntime.work.WorkRecordUnreadable
import dev.kore.agentruntime.work.WorkRefusal
import dev.kore.agentruntime.work.WorkRefused
import dev.kore.agentruntime.identity.WorkerIdentityUnavailable
import dev.kore.agentruntime.sandbox.AdmissionRefused
import dev.kore.agentruntime.sandbox.ArchiveNotConfirmed
import dev.kore.agentruntime.sandbox.AuditNotWritten
import dev.kore.agentruntime.sandbox.IdentityRefused
import dev.kore.agentruntime.sandbox.QuotaExceeded
import dev.kore.agentruntime.sandbox.RequestIdReused
import dev.kore.agentruntime.sandbox.ResumeNotListening
import dev.kore.agentruntime.sandbox.RunStateStale
import dev.kore.agentruntime.sandbox.SandboxExpired
import dev.kore.agentruntime.sandbox.SandboxMarked
import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxWaiting
import dev.kore.agentruntime.sandbox.WorkerNotRevoked
import dev.kore.agentruntime.sandbox.ShapeRefused
import dev.kore.agentruntime.sandbox.UnknownService
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxFilesNotWritten
import dev.kore.agentruntime.sandbox.SandboxNotHeld
import dev.kore.agentruntime.sandbox.NotMarkedForAPerson
import dev.kore.agentruntime.sandbox.PersonTerminalOpen
import dev.kore.agentruntime.sandbox.RequestKeyRefused
import dev.kore.agentruntime.sandbox.TerminalsFull
import jakarta.servlet.http.HttpServletRequest
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.context.request.RequestContextHolder
import org.springframework.web.context.request.ServletRequestAttributes
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException

data class ApiError(val code: String, val message: String?, val retry: Boolean, val detail: Map<String, Any?>)

data class WaitingSandbox(val waitReason: String, val step: String = "waiting")

class CallerUnknown(message: String, val retry: Boolean = false) : RuntimeException(message)

class KeySetTimeout(message: String) : RuntimeException(message)

class FieldInvalid(val field: String, message: String) : RuntimeException(message)

class HolderForbidden(val holder: String, caller: String) : RuntimeException(
    "The caller is $caller, and a start for the holder $holder needs a steer grant, " +
        "which a start cannot take yet. Send $caller as holder.",
)

class StartsOff(
    val flag: String = SANDBOX_API,
    reason: String = "The flag $SANDBOX_API is off for this caller, so no agent sandbox starts. " +
        "Ask the owner of agent-runtime to turn the flag on.",
) : RuntimeException("$reason You can still get, list and stop agent sandboxes.")

class RequestKeyHidden : RuntimeException(
    "The Idempotency-Key belongs to an agent sandbox that this caller cannot see. Send a new Idempotency-Key.",
)

private const val NOT_DONE = "The sandbox cluster did not do the call"
private const val ASK_OWNER = "ask the owner of agent-runtime; the service log names the cause."
private const val SEND_AGAIN = "$NOT_DONE. Send the call again. If it fails again, $ASK_OWNER"
private const val SAME_ANSWER = "$NOT_DONE, and the same call gets the same answer. " +
    "Ask the owner of agent-runtime; the service log names the cause."
private const val DO_NOT_SEND_AGAIN = "$SAME_ANSWER If the list of agent sandboxes shows one that you do not want, " +
    "stop it."

class WorkOff : RuntimeException(
    "The flag $TICKET_WORK is off, or the service cannot read it, so no ticket work starts. " +
        "Ask the owner of agent-runtime to turn the flag on, then send the call again.",
)

class WorkCloseOff : RuntimeException()

private const val WORK_CLOSE_OFF_NEXT = "The flag $TICKET_WORK_REPEAT is off, so the service closes no ticket. " +
    "Each agent sandbox takes one ticket, as before. Nothing changed."
private const val WORK_RUNS_NEXT = "The ticket still runs, so the service closes nothing. " +
    "Send the same ticket to the work route to read its state, then send the close once it is no longer working."
private const val WORK_RESULT_UNTAKEN_NEXT = "The checked result of this ticket is not taken yet, so the service closes nothing. " +
    "Fetch it with GET .../work/result, then send the close again."
private const val WORK_OTHER_TICKET_NEXT = "The ticket is not the one that the work of this agent sandbox holds. " +
    "Send the ticket number that the last work answer named."

private const val NOT_A_WORK = "The body is not a ticket request. Send a JSON object with the one field ticket, " +
    "a whole number from 1 up, such as {\"ticket\": 1234}."
private const val WORK_SANDBOX_NEXT = "The agent sandbox takes no ticket work now. It must be marked for sign-in " +
    "and held. Send the id of a marked agent sandbox that is held, then send the call again."
private const val WORK_SECRET_NEXT = "The service found a secret in the result of an earlier ticket. " +
    "End the agent sandbox, then end the session in the account settings."
private const val WORK_BUSY_NEXT = "Each agent sandbox takes one ticket, and this agent sandbox already has one. " +
    "Start the new ticket in a new agent sandbox."
private const val WORK_BUSY_FURTHER_NEXT = "The ticket before this one in this agent sandbox is not finished, or its checked " +
    "result is not taken yet. Wait until its work ends, take its result with GET .../work/result, then send this ticket again. " +
    "A refused or failed ticket has no result to take, so start a new agent sandbox for this ticket."
private const val WORK_TAKEN_NEXT = "The result of this ticket was already taken in this agent sandbox, so the service starts no work for it again. " +
    "Send the call with a new ticket number, then send the call again."
private const val WORK_RESULT_TAKEN_NEXT = "The result of this ticket was already taken, so the ticket needs no close. " +
    "Send the next ticket to the work route, with its own ticket number."
private const val WORK_REFUSED_CLAUDE_NEXT = "Nothing runs. Claude Code must wait at an empty input line in ~/work. " +
    "Attach, bring it there, then send the same call again."
private const val WORK_REFUSED_SOURCE_NEXT = "Nothing runs. The relay refuses the source of the ticket, " +
    "and the same source fails again. Correct the repository or send another ticket, then send the call again."
private const val WORK_REFUSED_RELAY_NEXT = "Nothing runs. The relay could not start the work. " +
    "Read terminal main, correct the cause, then send the call again."
private const val WORK_REFUSED_RUN_OPEN_NEXT = "Nothing runs. Another run is open in the relay of this agent sandbox. " +
    "Wait until its work ends in terminal main, then send the same call again."
private const val WORK_REFUSED_RUN_REPLACED_NEXT = "Nothing runs. The relay of this agent sandbox already replaced " +
    "the run number that the service gives to this ticket, so the same call fails again. Send the ticket to a new agent sandbox."
private const val WORK_REFUSED_RUN_TAKEN_NEXT = "Nothing runs. The relay of this agent sandbox no longer takes " +
    "the run number that the service gives to this ticket, so the same call fails again. Send the ticket to a new agent sandbox."
private const val WORK_TICKET_NEXT = "The ticket is not usable for work. Send the number of another open ticket " +
    "of corekraft/kore, then send the call again."
private const val WORK_SOURCE_NEXT = "The source of the ticket could not be read. Send the call again. " +
    "If it fails again, ask the owner of agent-runtime; the service log names the cause."
private const val WORK_SOURCE_SIZE_NEXT = "The source of the ticket is too large for the agent sandbox: " +
    "docs/ of main is over a limit of 1200 files, 2 MiB in one file or 12 MiB in total. " +
    "A smaller ticket does not fix it. The owner of agent-runtime raises the limit or docs/ gets smaller."
private const val WORK_SOURCE_SIZE_FILES_NEXT = "The source of the ticket is too large for the agent sandbox. " +
    "The docs of main and the files of the section Files count together against a limit of 1200 files, 2 MiB in one file " +
    "and 12 MiB in total. If your ticket has a section Files, name fewer or smaller files and send it again. " +
    "Else the owner of agent-runtime raises the limit or docs/ gets smaller."
private const val WORK_RELAY_NEXT = "The relay to the agent sandbox failed, and the work may have started. " +
    "Send the same call again: it reads the state of the work and starts no second work. " +
    "If it fails again, ask the owner of agent-runtime; the service log names the cause."

private const val WORK_OWNER_NEXT = "No owner login is set, so the service refuses the ticket of a person. " +
    "Put the GitHub login of the owner in the file owner-login of the ConfigMap agent-runtime-person, " +
    "then restart the service."
private const val WORK_NO_RESULT_NEXT = "The work of this agent sandbox has no checked result. " +
    "Send the start call for the same ticket again: it gives the state, and a code when the work failed or was refused. " +
    "Checked: fetch the result again; if this error comes back, the result file is missing, so ask the owner of agent-runtime. " +
    "Working or waiting: send the start call again later. " +
    "Failed with the code WORK_NOT_STARTED: send the start call once more, and the work starts again. " +
    "Refused, or failed with another code: the code says why; use a new agent sandbox."
private const val WORK_NOT_STARTED_NEXT = "No ticket was started in this agent sandbox. " +
    "Send the start call with the ticket number."

private const val OF_THE_PERSON = "dev.kore.agentruntime.api.ofThePerson"

internal fun HttpServletRequest.nameThePerson() = setAttribute(OF_THE_PERSON, true)

private fun request(): HttpServletRequest? =
    (RequestContextHolder.getRequestAttributes() as? ServletRequestAttributes)?.request

private const val MAY_HAVE_RUN = "The sandbox cluster did not confirm the command, and it may have run. " +
    "Look at its effect before you send it again; the service log names the cause."
private const val NOT_A_COMMAND = "The body is not a command request. Send a JSON object with the string " +
    "command, such as {\"command\": \"uname -a\"}."
internal const val NOT_A_RUN_CALL = "The body is not a run call. Send a JSON object with the string requestId, " +
    "which is a new id for each call, and the integer runVersion that get gives, such as " +
    "{\"requestId\": \"req-1\", \"runVersion\": 0}."
private const val NOT_A_START =
    "The body is not a start request. Send a JSON object with the strings suborg, lane, product, " +
        "idea and holder, and the boolean live. The boolean signIn, the list services, the string preset " +
        "and the object shape are optional. A shape has vcpu, memoryGiB, egress, secrets and timeLimitHours. No list holds a null."

@RestControllerAdvice(basePackageClasses = [ApiError::class])
class ApiErrors {
    private val log = LoggerFactory.getLogger(ApiErrors::class.java)

    @ExceptionHandler
    fun quotaExceeded(error: QuotaExceeded): ResponseEntity<ApiError> = refuse(
        HttpStatus.TOO_MANY_REQUESTS,
        "QUOTA_EXCEEDED",
        error,
        mapOf("suborg" to error.suborg, "quota" to error.quota),
    )

    @ExceptionHandler
    fun holderForbidden(error: HolderForbidden): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "HOLDER_FORBIDDEN", error, mapOf("holder" to error.holder))

    @ExceptionHandler
    fun startsOff(error: StartsOff): ResponseEntity<ApiError> =
        refuse(HttpStatus.NOT_FOUND, "STARTS_OFF", error, mapOf("flag" to error.flag))

    @ExceptionHandler
    fun actionFailed(error: SandboxActionFailed): ResponseEntity<ApiError> {
        log.warn("The sandbox cluster did not do a call: {}", error.withoutOutput)
        if (error.mayHaveRun) {
            val unsure = SandboxActionFailed(MAY_HAVE_RUN)
            return refuse(HttpStatus.BAD_GATEWAY, "ACTION_FAILED", unsure, emptyMap(), retry = false)
        }
        val left = error.leftBehind
        val next = when {
            left != null -> "$NOT_DONE, and it did not confirm that it removed the agent sandbox $left. " +
                "Stop the agent sandbox $left, then $ASK_OWNER"
            error.retry -> SEND_AGAIN
            request()?.getAttribute(OF_THE_PERSON) != null -> SAME_ANSWER
            else -> DO_NOT_SEND_AGAIN
        }
        val detail = if (left == null) emptyMap() else mapOf("id" to left)
        return refuse(HttpStatus.BAD_GATEWAY, "ACTION_FAILED", SandboxActionFailed(next), detail, retry = error.retry)
    }

    @ExceptionHandler
    fun consentRefused(error: ConsentRefused): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, error.code, error, emptyMap())

    @ExceptionHandler
    fun notTheHolder(error: NotTheHolder): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "NOT_THE_HOLDER", error, emptyMap())

    @ExceptionHandler
    fun sandboxMarked(error: SandboxMarked): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "SANDBOX_MARKED", error, mapOf("id" to error.id))

    @ExceptionHandler
    fun notHeld(error: SandboxNotHeld): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "SANDBOX_NOT_HELD", error, mapOf("id" to error.id))

    @ExceptionHandler
    fun requestIdReused(error: RequestIdReused): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "REQUEST_ID_REUSED", error, mapOf("id" to error.id))

    @ExceptionHandler
    fun runStateStale(error: RunStateStale): ResponseEntity<ApiError> = refuse(
        HttpStatus.CONFLICT,
        "RUN_STATE_STALE",
        error,
        mapOf("id" to error.status.id, "runState" to error.status.runState, "runVersion" to error.status.runVersion),
    )

    @ExceptionHandler
    fun resumeNotListening(error: ResumeNotListening): ResponseEntity<ApiError> {
        val status = error.status
        log.warn("The agent sandbox {} takes no connection after its resume: {}", status.id, error.withoutOutput)
        val next = if (error.retry) {
            "The agent sandbox is RUNNING at runVersion ${status.runVersion}, but it takes no connection yet. " +
                "Read runVersion with get, then send a resume with a new requestId and that runVersion."
        } else {
            "The agent sandbox is RUNNING, but it takes no connection. Do not send the resume again; " +
                "ask the owner of agent-runtime; the service log names the cause."
        }
        return refuse(
            HttpStatus.BAD_GATEWAY,
            "SANDBOX_NOT_LISTENING",
            error,
            mapOf("id" to status.id, "runState" to status.runState, "runVersion" to status.runVersion),
            retry = error.retry,
            message = next,
        )
    }

    @ExceptionHandler
    fun requestKeyRefused(error: RequestKeyRefused): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "REQUEST_KEY_CONFLICT", error, emptyMap())

    @ExceptionHandler
    fun personNotAllowed(error: PersonNotAllowed): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "PERSON_NOT_ALLOWED", error, emptyMap())

    @ExceptionHandler
    fun personRefused(error: PersonRefused): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "PERSON_REFUSED", error, emptyMap())

    @ExceptionHandler
    fun notMarkedForAPerson(error: NotMarkedForAPerson): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "SANDBOX_NOT_MARKED", error, mapOf("id" to error.id))

    @ExceptionHandler
    fun personTerminalOpen(error: PersonTerminalOpen): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "PERSON_TERMINAL_OPEN", error, mapOf("id" to error.id))

    @ExceptionHandler
    fun auditNotWritten(error: AuditNotWritten): ResponseEntity<ApiError> =
        refuse(HttpStatus.SERVICE_UNAVAILABLE, "AUDIT_NOT_WRITTEN", error, emptyMap())

    @ExceptionHandler
    fun terminalsFull(error: TerminalsFull): ResponseEntity<ApiError> =
        refuse(HttpStatus.TOO_MANY_REQUESTS, "TERMINALS_FULL", error, mapOf("limit" to error.limit), error.limit > 0)

    @ExceptionHandler
    fun actionUnavailable(error: SandboxActionUnavailable): ResponseEntity<ApiError> =
        refuse(HttpStatus.UNPROCESSABLE_CONTENT, "ACTION_NOT_AVAILABLE", error, emptyMap())

    @ExceptionHandler
    fun requestKeyHidden(error: RequestKeyHidden): ResponseEntity<ApiError> =
        refuse(HttpStatus.NOT_FOUND, "SANDBOX_NOT_FOUND", error, emptyMap())

    @ExceptionHandler
    fun sandboxNotFound(error: SandboxNotFound): ResponseEntity<ApiError> =
        refuse(HttpStatus.NOT_FOUND, "SANDBOX_NOT_FOUND", error, emptyMap())

    @ExceptionHandler
    fun sandboxExpired(error: SandboxExpired): ResponseEntity<ApiError> =
        refuse(HttpStatus.GONE, "SANDBOX_EXPIRED", error, emptyMap())

    @ExceptionHandler
    fun notANumber(error: MethodArgumentTypeMismatchException): ResponseEntity<ApiError> = fieldInvalid(
        FieldInvalid(error.name, "The query parameter ${error.name} is not a whole number. Send a whole number."),
    )

    @ExceptionHandler
    fun fieldInvalid(error: FieldInvalid): ResponseEntity<ApiError> =
        refuse(HttpStatus.BAD_REQUEST, "FIELD_INVALID", error, mapOf("field" to error.field))

    @ExceptionHandler
    fun unknownService(error: UnknownService): ResponseEntity<ApiError> =
        refuse(HttpStatus.BAD_REQUEST, "UNKNOWN_SERVICE", error, mapOf("service" to error.service))

    @ExceptionHandler
    fun shapeRefused(error: ShapeRefused): ResponseEntity<ApiError> =
        refuse(HttpStatus.UNPROCESSABLE_CONTENT, error.refusal.code, error, emptyMap())

    @ExceptionHandler
    fun archiveNotConfirmed(error: ArchiveNotConfirmed): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "ARCHIVE_NOT_CONFIRMED", error, mapOf("id" to error.id), retry = true)

    @ExceptionHandler
    fun sandboxWaiting(waiting: SandboxWaiting): ResponseEntity<WaitingSandbox> =
        ResponseEntity.status(HttpStatus.ACCEPTED).body(WaitingSandbox(waiting.reason))

    @ExceptionHandler
    fun admissionRefused(error: AdmissionRefused): ResponseEntity<ApiError> =
        refuse(HttpStatus.UNPROCESSABLE_CONTENT, error.code, error, emptyMap())

    @ExceptionHandler
    fun callerUnknown(error: CallerUnknown): ResponseEntity<ApiError> =
        refuse(HttpStatus.UNAUTHORIZED, "CALLER_UNKNOWN", error, emptyMap(), retry = error.retry)

    @ExceptionHandler
    fun keySetTimeout(error: KeySetTimeout): ResponseEntity<ApiError> =
        refuse(HttpStatus.SERVICE_UNAVAILABLE, "KEY_SET_TIMEOUT", error, emptyMap(), retry = true)

    @ExceptionHandler
    fun identityRefused(error: IdentityRefused): ResponseEntity<ApiError> =
        refuse(HttpStatus.UNPROCESSABLE_CONTENT, error.code, error, emptyMap())

    @ExceptionHandler
    fun workerIdentityUnavailable(error: WorkerIdentityUnavailable): ResponseEntity<ApiError> =
        refuse(HttpStatus.SERVICE_UNAVAILABLE, "IDENTITY_UNAVAILABLE", error, emptyMap(), retry = true)

    @ExceptionHandler
    fun workerNotRevoked(error: WorkerNotRevoked): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "WORKER_NOT_REVOKED", error, mapOf("id" to error.id), retry = true)

    @ExceptionHandler
    fun workOff(error: WorkOff): ResponseEntity<ApiError> = refuse(HttpStatus.NOT_FOUND, "WORK_OFF", error, emptyMap())

    @ExceptionHandler
    fun ownerLoginNotSet(error: OwnerLoginNotSet): ResponseEntity<ApiError> =
        refuse(HttpStatus.SERVICE_UNAVAILABLE, "WORK_OWNER", error, emptyMap(), message = WORK_OWNER_NEXT)

    @ExceptionHandler
    fun sandboxRefusesWork(error: SandboxRefusesWork): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "WORK_SANDBOX", error, emptyMap(), message = WORK_SANDBOX_NEXT)

    @ExceptionHandler
    fun secretInResult(error: SecretInResult): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "WORK_SECRET", error, emptyMap(), message = WORK_SECRET_NEXT)

    @ExceptionHandler
    fun workBusy(error: WorkBusy): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "WORK_BUSY", error, emptyMap(), message = if (error.furtherTicket) WORK_BUSY_FURTHER_NEXT else WORK_BUSY_NEXT)

    @ExceptionHandler
    fun workTicketTaken(error: WorkTicketTaken): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "WORK_TAKEN", error, emptyMap(), message = WORK_TAKEN_NEXT)

    @ExceptionHandler
    fun workResultTaken(error: WorkResultTaken): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "WORK_TAKEN", error, emptyMap(), message = WORK_RESULT_TAKEN_NEXT)

    @ExceptionHandler
    fun workFilesRefused(error: WorkFilesRefused): ResponseEntity<ApiError> =
        refuse(HttpStatus.UNPROCESSABLE_CONTENT, "WORK_FILES", error, emptyMap())

    @ExceptionHandler
    fun filesNotWritten(error: SandboxFilesNotWritten): ResponseEntity<ApiError> =
        refuse(HttpStatus.BAD_GATEWAY, "FILES_NOT_WRITTEN", error, mapOf("id" to error.id), retry = error.ended)

    @ExceptionHandler
    fun workCloseOff(error: WorkCloseOff): ResponseEntity<ApiError> =
        refuse(HttpStatus.NOT_FOUND, "WORK_CLOSE_OFF", error, emptyMap(), message = WORK_CLOSE_OFF_NEXT)

    @ExceptionHandler
    fun workRuns(error: WorkRuns): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "WORK_RUNS", error, emptyMap(), message = WORK_RUNS_NEXT)

    @ExceptionHandler
    fun workResultUntaken(error: WorkResultUntaken): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "WORK_RESULT_UNTAKEN", error, emptyMap(), message = WORK_RESULT_UNTAKEN_NEXT)

    @ExceptionHandler
    fun workOtherTicket(error: WorkOtherTicket): ResponseEntity<ApiError> =
        refuse(HttpStatus.NOT_FOUND, "WORK_OTHER_TICKET", error, emptyMap(), message = WORK_OTHER_TICKET_NEXT)

    @ExceptionHandler
    fun workRefused(error: WorkRefused): ResponseEntity<ApiError> =
        refuse(
            HttpStatus.CONFLICT,
            "WORK_REFUSED",
            error,
            error.causeCode?.let { mapOf("cause" to it) } ?: emptyMap(),
            retry = error.retry,
            message = workRefusedNext(error),
        )

    private fun workRefusedNext(error: WorkRefused): String =
        when (error.causeCode) {
            "RUN_OPEN" -> WORK_REFUSED_RUN_OPEN_NEXT
            "RUN_REPLACED" -> WORK_REFUSED_RUN_REPLACED_NEXT
            "RUN_TAKEN" -> WORK_REFUSED_RUN_TAKEN_NEXT
            else ->
                when (error.reason) {
                    WorkRefusal.CLAUDE_NOT_WAITING -> WORK_REFUSED_CLAUDE_NEXT
                    WorkRefusal.SOURCE_REFUSED -> WORK_REFUSED_SOURCE_NEXT
                    WorkRefusal.RELAY_NOT_STARTED -> WORK_REFUSED_RELAY_NEXT
                }
        }

    @ExceptionHandler
    fun ticketNotUsable(error: TicketNotUsable): ResponseEntity<ApiError> =
        refuse(HttpStatus.UNPROCESSABLE_CONTENT, "WORK_TICKET", error, emptyMap(), message = WORK_TICKET_NEXT)

    @ExceptionHandler
    fun sourceUnreadable(error: SourceUnreadable): ResponseEntity<ApiError> =
        refuse(
            HttpStatus.BAD_GATEWAY,
            "WORK_SOURCE",
            error,
            emptyMap(),
            retry = error.retry,
            message = error.message?.takeIf(String::isNotBlank) ?: WORK_SOURCE_NEXT,
        )

    @ExceptionHandler
    fun sourceTooLarge(error: SourceTooLarge): ResponseEntity<ApiError> =
        refuse(
            HttpStatus.UNPROCESSABLE_CONTENT,
            "WORK_SOURCE_SIZE",
            error,
            emptyMap(),
            message = if (error.files) WORK_SOURCE_SIZE_FILES_NEXT else WORK_SOURCE_SIZE_NEXT,
        )

    @ExceptionHandler
    fun relayFailed(error: RelayFailed): ResponseEntity<ApiError> =
        refuse(HttpStatus.BAD_GATEWAY, "WORK_RELAY", error, emptyMap(), message = WORK_RELAY_NEXT)

    @ExceptionHandler
    fun workRecordUnreadable(error: WorkRecordUnreadable): ResponseEntity<ApiError> =
        refuse(HttpStatus.INTERNAL_SERVER_ERROR, "WORK_RECORD", error, emptyMap(), retry = false, message = "The work record is corrupted. Ask the owner of agent-runtime to repair or remove it, then send the call again.")

    @ExceptionHandler
    fun workNoResult(error: WorkNoResult): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "WORK_NO_RESULT", error, emptyMap(), message = WORK_NO_RESULT_NEXT)

    @ExceptionHandler
    fun workNotStarted(error: WorkNotStarted): ResponseEntity<ApiError> =
        refuse(HttpStatus.NOT_FOUND, "WORK_NOT_STARTED", error, emptyMap(), message = WORK_NOT_STARTED_NEXT)

    @ExceptionHandler
    fun workNotHeld(error: WorkNotHeld): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "WORK_NOT_HELD", error, emptyMap())

    @ExceptionHandler(HttpMessageNotReadableException::class)
    fun unreadableBody(request: HttpServletRequest): ResponseEntity<ApiError> = fieldInvalid(
        FieldInvalid("body", bodyHelp(request.requestURI)),
    )

    private fun bodyHelp(uri: String): String = when {
        uri.endsWith("/commands") -> NOT_A_COMMAND
        uri.endsWith("/suspend") || uri.endsWith("/resume") -> NOT_A_RUN_CALL
        uri.endsWith("/work") -> NOT_A_WORK
        uri.endsWith("/work/close") -> NOT_A_WORK
        else -> NOT_A_START
    }

    private fun refuse(
        status: HttpStatus,
        code: String,
        error: RuntimeException,
        detail: Map<String, Any?>,
        retry: Boolean = false,
        message: String? = error.message,
    ): ResponseEntity<ApiError> {
        request()?.nameRefusal(code)
        return ResponseEntity.status(status).body(ApiError(code, message, retry, detail))
    }
}
