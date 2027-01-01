package dev.kore.agentruntime.consent

import dev.kore.agentruntime.flags.TICKET_WORK_LANES
import java.nio.file.Path
import java.time.Instant

open class ConsentRefused(message: String, val code: String = "CONSENT_REFUSED") : RuntimeException(message)

class ConsentNotStarted(number: Int, start: Instant) : ConsentRefused(
    "The consent $number starts at $start. Send the give after that time, or ask the owner of agent-runtime for a consent with an earlier start.",
)

class ConsentEnded(number: Int, end: Instant) : ConsentRefused(
    "The consent $number ended at $end, so the service refuses each give. Ask the owner of agent-runtime for a new consent with a new number.",
)

class CountMissing(number: Int) : ConsentRefused(
    "The count file of the consent $number is missing. The service never makes it a second time, and it makes it only " +
        "in the first hour after the consent starts. Ask the owner of agent-runtime for a new consent with a new number.",
)

class CountUnreadable(number: Int, file: Path, problem: String) : ConsentRefused(
    "The count file $file of the consent $number $problem, so the service refuses each give. Ask the owner of agent-runtime to check the volume.",
)

class TicketLimit(number: Int, most: Int) : ConsentRefused(
    "The consent $number allows $most tickets, and all of them are given. Ask the owner of agent-runtime for a new consent with a new number.",
)

class RequestIdUsed(requestId: String, ticket: Int) : ConsentRefused(
    "The request id $requestId is already used for the ticket $ticket. Send a new Idempotency-Key for each new ticket.",
)

class ConsentStopped(number: Int) : ConsentRefused(
    "The consent $number was stopped by its person, so the service refuses each call of its client. " +
        "A restart does not lift the stop. Ask the owner of agent-runtime for a new consent with a new number.",
)

class ConsentStopUnreadable(number: Int, file: Path) : ConsentRefused(
    "The stop file $file of the consent $number cannot be checked, so the service refuses each call of its client. " +
        "Ask the owner of agent-runtime to check the volume.",
)

class ConsentOff : ConsentRefused(
    "The flag $TICKET_WORK_LANES is off, or the service cannot read it, so no client gives a ticket under a consent. " +
        "Ask the owner of agent-runtime to turn the flag on, then send the call again.",
)

class NotAClient : ConsentRefused(
    "Only the person who holds the agent sandbox, or a client that a consent names, may call this route. " +
        "Send the token of that person or of that client, or ask the owner of agent-runtime to name the client in the consent.",
)

class ClientCallNotUnderConsent : ConsentRefused(
    "The consent covers only three calls of a client that it names: give a ticket, read its state and read its result. " +
        "The flag $TICKET_WORK_LANES guards those three calls. A route for the person takes the token of the person. " +
        "An agent route takes the token of an agent client that the consent does not name, which holds the agent sandbox " +
        "where the route needs a holder. Do not send this route with the token of the named client.",
)

class StateReadsOnlyByClient(sandbox: String) : ConsentRefused(
    "Only the client that a consent names reads the state of a ticket on this route. " +
        "The person reads the state by sending the ticket again with POST /api/v1/agent-sandboxes/$sandbox/work, such as {\"ticket\": 1234}.",
)

class TicketHeldOutsideConsent(number: Int, ticket: Int) : ConsentRefused(
    "The agent sandbox already holds the ticket $ticket, which was not given under the consent $number, so this consent cannot give it. " +
        "Ask the person to take its result or close it in the agent sandbox once its work has ended, then give another ticket under the consent. " +
        "A second ticket needs the flag agent-runtime.ticket-work-repeat. With that flag off, ask the owner of agent-runtime to turn it on, " +
        "or name a new sandbox in a new consent.",
)

class StopWrittenCountUnreadable(number: Int) : ConsentRefused(
    "The consent $number is stopped by its stop file, so no call of it goes on. Its count file cannot be read, so the stop mark is not in it. " +
        "The owner of agent-runtime must repair the count file. Until then the stop file keeps each call refused.",
)

class TicketNotGivenUnderConsent(number: Int, ticket: Int) : ConsentRefused(
    "The ticket $ticket was not given under the consent $number, so this client reads only the tickets that it gave under this consent. " +
        "Give the ticket under the consent first, then read it.",
)

class TicketNotInQueue(number: Int, queue: String, ticket: Int) : ConsentRefused(
    "The ticket $ticket has no label $queue, the queue of the consent $number, so the service refuses the give. " +
        "Ask a named account of the repository to add the label to the issue, then send the give again.",
    "TICKET_NOT_IN_QUEUE",
)

class TicketTextChanged(number: Int, ticket: Int) : ConsentRefused(
    "The text of the ticket $ticket changed after the pick of the consent $number, so its sum differs from the sum of the give. " +
        "Pick the ticket again, and send the give with the sum of its new text.",
    "TICKET_TEXT_CHANGED",
)
