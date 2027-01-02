package dev.kore.lanes.wayfinder.order

import dev.kore.lanes.wayfinder.ChangeLog
import dev.kore.lanes.wayfinder.InMemoryChangeLog
import java.time.Clock
import java.util.function.Supplier
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.context.annotation.AnnotationConfigApplicationContext

class OrderRuleListTest {
    private val context = AnnotationConfigApplicationContext().apply {
        registerBean(ChangeLog::class.java, Supplier<ChangeLog> { InMemoryChangeLog(Clock.systemUTC()) })
        register(UnblocksRule::class.java, LowestIssueFirst::class.java, NextSlice::class.java)
        refresh()
    }

    @AfterEach
    fun closeTheContext() {
        context.close()
    }

    @Test
    fun `lists the number rule before the unblocks rule, though the unblocks rule is registered first`() {
        val rules = context.getBeanProvider(OrderRule::class.java).orderedStream().map { it.javaClass.simpleName }.toList()

        assertThat(rules).containsExactly("LowestIssueFirst", "UnblocksRule")
    }

    @Test
    fun `gives slice 5 through the Spring rule list, because two open slices wait on it`() {
        accept("1")
        accept("5")
        accept("6", blockers = listOf("5"))
        accept("7", blockers = listOf("5"))

        assertThat(context.getBean(NextSlice::class.java).next(GOAL)?.slice).isEqualTo("5")
    }

    private fun accept(slice: String, blockers: List<String> = emptyList()) {
        context.getBean(ChangeLog::class.java).append(
            "slice-accepted",
            mapOf("slice" to slice, "goal" to GOAL, "blockers" to blockers),
            "owner",
        )
    }

    companion object {
        private const val GOAL = "prove-the-example-goal"
    }
}
