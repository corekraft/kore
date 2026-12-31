package dev.kore.agentruntime.consent

import java.nio.file.Files
import java.nio.file.Path
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ConsentDecisionRecordTest {
    private val record = Path.of(
        "../../docs/domains/agent-runtime/decisions/0477-the-lanes-client-gives-a-ticket-and-takes-its-result-under-a-consent-off.md",
    )

    @Test
    fun `the consent decision record states the flag, the count, the stop and the one replica`() {
        val text = Files.readString(record)
        listOf(
            "The flag `agent-runtime.ticket-work-lanes` is off.",
            "The consent is configuration of the service, outside the source folders. A code ticket cannot change the consent file.",
            "The highest number is at most 25.",
            "The service makes the count file of a new consent number only in the first 60 minutes after the start time.",
            "The service never starts a count again from 0. A new start needs a new consent number.",
            "Only the person who gave the consent can stop it.",
            "The service starts with one replica only.",
        ).forEach { rule -> assertTrue(text.contains(rule), "The decision record does not state: $rule") }
    }
}
