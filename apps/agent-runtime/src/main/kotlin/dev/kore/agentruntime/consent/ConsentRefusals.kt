package dev.kore.agentruntime.consent

import dev.kore.agentruntime.flags.CONSENT
import java.nio.file.Path
import java.time.Instant

open class ConsentRefused(message: String) : RuntimeException(message)

class ConsentNotStarted(number: Int, start: Instant) : ConsentRefused(
    "The consent $number starts at $start. Send the give after that time, or ask the owner of agent-runtime for a consent with an earlier start.",
)

class ConsentEnded(number: Int, end: Instant) : ConsentRefused(
    "The consent $number ended at $end, so the service refuses each give. Ask the owner of agent-runtime for a new consent with a new number.",
)

class CountMissing(number: Int) : ConsentRefused(
    "The count file of the consent $number is missing, and its first hour has passed, so the service makes no count file for it now. " +
        "Ask the owner of agent-runtime for a new consent with a new number.",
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

class ConsentOff : ConsentRefused(
    "The flag $CONSENT is off, or the service cannot read it, so no client gives a ticket under a consent. " +
        "Ask the owner of agent-runtime to turn the flag on, then send the call again.",
)

class NotAClient : ConsentRefused(
    "Only a client that a consent names reads a ticket on this route. Send the token of that client, " +
        "or ask the owner of agent-runtime to name it in the consent.",
)
