package dev.kore.bff.agentstate

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe

class AgentStateRuleTest :
    DescribeSpec({
        describe("the agent state rule") {
            it("gives silent for a registered agent that never reported") {
                stateOf() shouldBe AgentState.SILENT
            }

            it("gives silent once its last activity is past the promised time") {
                stateOf(telemetry(1, 31, EventKind.ACTIVITY)) shouldBe AgentState.SILENT
            }

            it("keeps an agent working at the edge of the promised time") {
                stateOf(telemetry(1, 30, EventKind.ACTIVITY)) shouldBe AgentState.WORKING
            }

            it("gives silent for an activity dated after the clock, never working") {
                val future =
                    AgentEvent(1, NOW.plusSeconds(60), EventSource.TELEMETRY, EventKind.ACTIVITY)

                AgentStateRule.of(listOf(future), PROMISED, NOW) shouldBe AgentState.SILENT
            }

            it("ignores a done claim that the agent writes about itself") {
                stateOf(
                    telemetry(1, 5, EventKind.ACTIVITY),
                    agentClaim(2, EventKind.SUCCEEDED),
                ) shouldBe AgentState.WORKING
            }

            it("ignores a blocked claim that the agent writes about itself") {
                stateOf(
                    telemetry(1, 5, EventKind.ACTIVITY),
                    agentClaim(2, EventKind.BLOCKED),
                ) shouldBe AgentState.WORKING
            }

            it("keeps a failed run failed even when the agent has gone silent since") {
                stateOf(
                    telemetry(1, 120, EventKind.ACTIVITY),
                    telemetry(2, 119, EventKind.FAILED),
                ) shouldBe AgentState.FAILED
            }

            it("takes the outcome with the highest sequence, not the one listed last") {
                stateOf(
                    telemetry(3, 5, EventKind.SUCCEEDED),
                    telemetry(2, 6, EventKind.FAILED),
                    telemetry(1, 7, EventKind.ACTIVITY),
                ) shouldBe AgentState.DONE
            }

            it("shows blocked while a blocker is raised") {
                stateOf(
                    telemetry(1, 5, EventKind.ACTIVITY),
                    telemetry(2, 4, EventKind.BLOCKED),
                ) shouldBe AgentState.BLOCKED
            }

            it("shows working again after a later unblock") {
                stateOf(
                    telemetry(1, 5, EventKind.ACTIVITY),
                    telemetry(2, 4, EventKind.BLOCKED),
                    telemetry(3, 3, EventKind.UNBLOCKED),
                ) shouldBe AgentState.WORKING
            }

            it("shows waiting until every opened request is answered") {
                stateOf(
                    telemetry(1, 5, EventKind.ACTIVITY),
                    telemetry(2, 4, EventKind.REQUEST_OPENED),
                    telemetry(3, 3, EventKind.REQUEST_OPENED),
                    telemetry(4, 2, EventKind.REQUEST_ANSWERED),
                ) shouldBe AgentState.WAITING
            }

            it("shows working once every opened request is answered") {
                stateOf(
                    telemetry(1, 5, EventKind.ACTIVITY),
                    telemetry(2, 4, EventKind.REQUEST_OPENED),
                    telemetry(3, 3, EventKind.REQUEST_ANSWERED),
                ) shouldBe AgentState.WORKING
            }

            it("counts a repeated delivery once, so a repeated answer keeps the agent waiting") {
                stateOf(
                    telemetry(1, 5, EventKind.ACTIVITY),
                    telemetry(2, 4, EventKind.REQUEST_OPENED),
                    telemetry(3, 3, EventKind.REQUEST_OPENED),
                    telemetry(4, 2, EventKind.REQUEST_ANSWERED),
                    telemetry(4, 2, EventKind.REQUEST_ANSWERED),
                ) shouldBe AgentState.WAITING
            }

            it("shows blocked before waiting when both hold") {
                stateOf(
                    telemetry(1, 5, EventKind.ACTIVITY),
                    telemetry(2, 4, EventKind.REQUEST_OPENED),
                    telemetry(3, 3, EventKind.BLOCKED),
                ) shouldBe AgentState.BLOCKED
            }
        }

        describe("the fixtures of the agent state rule") {
            it("has exactly one fixture for each of the six states") {
                AGENT_STATE_FIXTURES.map { it.expected }.sortedBy { it.ordinal } shouldBe
                    AgentState.entries.toList()
            }

            AGENT_STATE_FIXTURES.forEach { fixture ->
                it("gives ${fixture.expected.wire} for ${fixture.name}") {
                    AgentStateRule.of(fixture.events, PROMISED, NOW) shouldBe fixture.expected
                }
            }
        }
    })
