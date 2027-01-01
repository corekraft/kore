package dev.kore.lanes.rules

import dev.kore.lanes.events.Event
import dev.kore.lanes.events.FakeEventPort
import dev.kore.lanes.events.FixtureEvents
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.timeline.InMemoryTimelineStore
import dev.kore.lanes.timeline.TimelineLine
import dev.kore.lanes.timeline.TimelineLog
import dev.kore.lanes.timeline.TimelineResult
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class RulesEngineTest {
    private val store = InMemoryTimelineStore()
    private val logs = mutableListOf<String>()
    private val firedAt = Instant.parse("2026-12-20T10:00:00Z")
    private val rulesOff: FlagSource = { name -> name == "lanes-requests" }
    private val rulesOn: FlagSource = { name -> name == "lanes-rules" || name == "lanes-requests" }

    private val defaults =
        """{"normalAgeMinutes": {"received": 1440, "grilling": 2880, "specced": 1440, "delivering": 10080}}"""

    private class MapRuleFiles(private val files: Map<String, String>) : RuleFiles {
        override fun names(): List<String> = files.keys.toList()

        override fun read(name: String): String = files.getValue(name)
    }

    @Test
    fun `a fixture event that matches a rule writes one dry-run line and leaves the state unchanged`() {
        val event = eventOf("state-too-old")
        val state = RuleState(request = "request-example", requestState = "grilling")
        val port = eventPort()

        engine(port, rules = mapOf("state-too-old-reports.yaml" to ruleJson()), flags = rulesOff, stateOf = { state })

        port.accept(event)

        assertThat(store.lines("request-example"))
            .containsExactly(
                TimelineLine(
                    lineId = "fixture-state-too-old:state-too-old-reports",
                    at = firedAt,
                    rule = "state-too-old-reports",
                    event = "state-too-old",
                    before = "grilling",
                    after = "grilling",
                    result = TimelineResult.DRY_RUN,
                    text = "The state is older than normal.",
                ),
            )
    }

    @Test
    fun `with the flag on a matching rule whose action is not registered writes one refused line with action-not-registered`() {
        val event = eventOf("state-too-old")
        val port = eventPort()

        engine(port, rules = mapOf("state-too-old-reports.yaml" to ruleJson()), flags = rulesOn)

        port.accept(event)

        assertThat(store.lines("request-example"))
            .containsExactly(
                TimelineLine(
                    lineId = "fixture-state-too-old:state-too-old-reports",
                    at = firedAt,
                    rule = "state-too-old-reports",
                    event = "state-too-old",
                    before = "grilling",
                    after = "grilling",
                    result = TimelineResult.REFUSED,
                    text = "action-not-registered: register the action in ActionList or remove it from the rule",
                ),
            )
    }

    @Test
    fun `delivers the same event twice as one dry-run line`() {
        val event = eventOf("state-too-old")
        val port = eventPort()

        engine(port, rules = mapOf("state-too-old-reports.yaml" to ruleJson()), flags = rulesOff)

        port.accept(event)
        port.accept(event)

        assertThat(store.lines("request-example")).hasSize(1)
        assertThat(store.lines("request-example").single().result).isEqualTo(TimelineResult.DRY_RUN)
    }

    @Test
    fun `delivers the same event twice as one refused line while the flag is on`() {
        val event = eventOf("state-too-old")
        val port = eventPort()

        engine(port, rules = mapOf("state-too-old-reports.yaml" to ruleJson()), flags = rulesOn)

        port.accept(event)
        port.accept(event)

        assertThat(store.lines("request-example")).hasSize(1)
        assertThat(store.lines("request-example").single().result).isEqualTo(TimelineResult.REFUSED)
    }

    @Test
    fun `writes one log line naming lanes-requests and stores no line while the flag lanes-requests is off`() {
        val event = eventOf("state-too-old")
        val port = eventPort()

        engine(port, rules = mapOf("state-too-old-reports.yaml" to ruleJson()), flags = { false })

        port.accept(event)

        assertThat(logs)
            .containsExactly(
                "Dropped rule line \"fixture-state-too-old:state-too-old-reports\" for request \"request-example\": the flag lanes-requests is off. Turn on lanes-requests to store rule lines.",
            )
        assertThat(store.lines("request-example")).isEmpty()
    }

    @Test
    fun `writes no line for an event whose kind has no rule`() {
        val event = eventOf("ci-finished")
        val port = eventPort()

        engine(port, rules = mapOf("state-too-old-reports.yaml" to ruleJson()), flags = rulesOff)

        port.accept(event)

        assertThat(store.lines("request-example")).isEmpty()
    }

    @Test
    fun `writes no line when the request guard does not match the state`() {
        val event = eventOf("state-too-old")
        val port = eventPort()

        engine(
            port,
            rules = mapOf("state-too-old-reports.yaml" to ruleJson(guard = "request:delivering")),
            flags = rulesOff,
        )

        port.accept(event)

        assertThat(store.lines("request-example")).isEmpty()
    }

    @Test
    fun `matches a leaf guard on the leaf state`() {
        val event = eventOf("ci-finished")
        val state = RuleState(request = "lanes-1", requestState = "delivering", leafState = "eligible")
        val port = eventPort()

        engine(
            port,
            rules = mapOf("ci-green.yaml" to ruleJson(name = "ci-green-moves-leaf", event = "ci-finished", guard = "leaf:eligible")),
            flags = rulesOff,
            stateOf = { state },
        )

        port.accept(event)

        assertThat(store.lines("lanes-1")).hasSize(1)
        assertThat(store.lines("lanes-1").single().rule).isEqualTo("ci-green-moves-leaf")
    }

    @Test
    fun `does not match a leaf guard when the leaf state is another state`() {
        val event = eventOf("ci-finished")
        val state = RuleState(request = "lanes-1", requestState = "delivering", leafState = "claimed")
        val port = eventPort()

        engine(
            port,
            rules = mapOf("ci-green.yaml" to ruleJson(name = "ci-green-moves-leaf", event = "ci-finished", guard = "leaf:eligible")),
            flags = rulesOff,
            stateOf = { state },
        )

        port.accept(event)

        assertThat(store.lines("lanes-1")).isEmpty()
    }

    @Test
    fun `matches an any guard when no state is known`() {
        val event = eventOf("ci-finished")
        val state = RuleState(request = "lanes-1", requestState = null, leafState = null)
        val port = eventPort()

        engine(
            port,
            rules = mapOf("ci-any.yaml" to ruleJson(name = "ci-any", event = "ci-finished", guard = "any")),
            flags = rulesOff,
            stateOf = { state },
        )

        port.accept(event)

        assertThat(store.lines("lanes-1")).hasSize(1)
        assertThat(store.lines("lanes-1").single().before).isNull()
        assertThat(store.lines("lanes-1").single().after).isNull()
    }

    @Test
    fun `writes a fired line with the rule text when every action is in the action list`() {
        val event = eventOf("state-too-old")
        val port = eventPort()

        engine(
            port,
            rules = mapOf("state-too-old-reports.yaml" to ruleJson()),
            flags = rulesOn,
            actionList = ActionList(setOf("write-timeline-line")),
        )

        port.accept(event)

        assertThat(store.lines("request-example"))
            .containsExactly(
                TimelineLine(
                    lineId = "fixture-state-too-old:state-too-old-reports",
                    at = firedAt,
                    rule = "state-too-old-reports",
                    event = "state-too-old",
                    before = "grilling",
                    after = "grilling",
                    result = TimelineResult.FIRED,
                    text = "The state is older than normal.",
                ),
            )
    }

    @Test
    fun `skips a rule file with merge-pull-request and writes one log line with its name and the reason`() {
        val mergeRule = ruleJson(name = "merge", actions = "[\"merge-pull-request\"]")
        val reason =
            runCatching { RuleFile.parse("merge.yaml", mergeRule) }
                .exceptionOrNull()
                ?.message
        val port = eventPort()

        engine(
            port,
            rules =
                mapOf(
                    "defaults.yaml" to defaults,
                    "state-too-old-reports.yaml" to ruleJson(),
                    "merge.yaml" to mergeRule,
                ),
            flags = rulesOff,
        )

        assertThat(logs).containsExactly("Skipped rule file \"merge.yaml\": $reason")

        port.accept(eventOf("state-too-old"))

        assertThat(store.lines("request-example")).hasSize(1)
    }

    private fun eventOf(kind: String): Event = FixtureEvents.load().first { it.kind == kind }

    private fun eventPort(): FakeEventPort = FakeEventPort()

    private fun engine(
        port: FakeEventPort,
        rules: Map<String, String>,
        flags: FlagSource,
        stateOf: RuleStateSource =
            RuleStateSource { event ->
                val request = event.detail["request"] as? String ?: return@RuleStateSource null
                RuleState(request = request, requestState = event.detail["state"] as? String)
            },
        actionList: ActionList = ActionList(),
    ) {
        RulesEngine(
            files = MapRuleFiles(rules),
            eventPort = port,
            timeline = TimelineLog(store, flags),
            timelineStore = store,
            flags = flags,
            states = stateOf,
            actionList = actionList,
            now = { firedAt },
            log = { message -> logs += message },
        )
    }

    private fun ruleJson(
        name: String = "state-too-old-reports",
        event: String = "state-too-old",
        guard: String = "request:grilling",
        actions: String = "[\"write-timeline-line\"]",
        text: String = "The state is older than normal.",
    ): String =
        """{"name": "$name", "event": "$event", "guard": "$guard", "actions": $actions, "text": "$text"}"""
}
