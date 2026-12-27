package dev.kore.lanes.push

import dev.kore.lanes.Application
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.ApplicationContext
import org.springframework.scheduling.config.ScheduledTaskHolder
import org.springframework.test.context.TestPropertySource

@SpringBootTest(classes = [Application::class])
@TestPropertySource(properties = ["spring.task.scheduling.pool.size=1"])
class LaneSubjectPushJobIntegrationTest(private val applicationContext: ApplicationContext) {

    @Test
    fun springRegistersScheduledTaskWhenSchedulingIsEnabled() {
        val taskHolders = applicationContext.getBeansOfType(ScheduledTaskHolder::class.java).values
        assertThat(taskHolders).isNotEmpty

        val foundTask = taskHolders.asSequence()
            .flatMap { it.scheduledTasks }
            .any { task ->
                task.toString().contains("LaneSubjectPushJob") && task.toString().contains("push")
            }

        assertThat(foundTask).isTrue
    }
}
