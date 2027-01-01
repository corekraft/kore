package dev.kore.lanes.rules

import dev.kore.lanes.events.Event
import dev.kore.lanes.events.EventHandler
import dev.kore.lanes.events.EventPort
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.timeline.AddLineResult
import dev.kore.lanes.timeline.TimelineLine
import dev.kore.lanes.timeline.TimelineLog
import dev.kore.lanes.timeline.TimelineResult
import dev.kore.lanes.timeline.TimelineStore
import java.time.Instant
import org.slf4j.LoggerFactory

private val rulesEngineLog = LoggerFactory.getLogger("dev.kore.lanes.rules")

class RulesEngine(
    files: RuleFiles,
    eventPort: EventPort,
    private val timeline: TimelineLog,
    private val timelineStore: TimelineStore,
    private val flags: FlagSource,
    private val states: RuleStateSource,
    private val actionList: ActionList = ActionList(),
    private val now: () -> Instant = { Instant.now() },
    private val log: (String) -> Unit = { message -> rulesEngineLog.warn(message) },
) : EventHandler {
    private val rules: List<Rule> = RuleSet.load(files, log)

    init {
        eventPort.subscribe(EventHandler { event -> handle(event) })
    }

    override fun handle(event: Event) {
        val state = states.stateOf(event) ?: return
        val before = state.requestState ?: state.leafState
        for (rule in rules) {
            if (rule.event != event.kind) continue
            if (!guardHolds(rule.guard, state)) continue
            val lineId = "${event.id}:${rule.name}"
            if (timelineStore.lines(state.request).any { it.lineId == lineId && it.rule == rule.name }) continue
            val result = resultOf(rule)
            val line =
                TimelineLine(
                    lineId = lineId,
                    at = now(),
                    rule = rule.name,
                    event = event.kind,
                    before = before,
                    after = before,
                    result = result,
                    text = if (result == TimelineResult.REFUSED) ACTION_NOT_REGISTERED else rule.text,
                )
            val addResult = timeline.addLine(state.request, line)
            if (addResult == AddLineResult.Off) {
                log(
                    "Dropped rule line \"$lineId\" for request \"${state.request}\": the flag ${TimelineLog.FLAG} is off. " +
                        "Turn on ${TimelineLog.FLAG} to store rule lines.",
                )
            }
        }
    }

    private fun resultOf(rule: Rule): TimelineResult =
        when {
            !isOn(RULES_FLAG, flags) -> TimelineResult.DRY_RUN
            rule.actions.any { !actionList.contains(it) } -> TimelineResult.REFUSED
            else -> TimelineResult.FIRED
        }

    private fun guardHolds(guard: Guard, state: RuleState): Boolean =
        when (guard) {
            Guard.AnyState -> true
            is Guard.Request -> state.requestState == guard.state
            is Guard.Leaf -> state.leafState == guard.state
        }

    companion object {
        const val RULES_FLAG = "lanes-rules"
        const val ACTION_NOT_REGISTERED = "action-not-registered: register the action in ActionList or remove it from the rule"
    }
}
