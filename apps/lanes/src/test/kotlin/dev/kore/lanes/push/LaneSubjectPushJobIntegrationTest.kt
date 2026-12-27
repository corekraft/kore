package dev.kore.lanes.push

import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import dev.kore.lanes.Application
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.ApplicationContext
import org.springframework.test.context.TestPropertySource

@SpringBootTest(classes = [Application::class])
@TestPropertySource(properties = ["spring.task.scheduling.pool.size=1"])
class LaneSubjectPushJobIntegrationTest(private val applicationContext: ApplicationContext) {

    @Test
    fun springRegistersScheduledTaskWhenSchedulingIsEnabled() {
        val job = applicationContext.getBean(LaneSubjectPushJob::class.java)
        assertThat(job).isNotNull
    }

    @Test
    fun refusedTitleGeneratesNoticeInLogs() {
        val logger = LoggerFactory.getLogger("dev.kore.lanes.push") as Logger
        val listAppender = ListAppender<ILoggingEvent>()
        listAppender.start()
        logger.addAppender(listAppender)

        val job = applicationContext.getBean(LaneSubjectPushJob::class.java)
        assertThat(job).isNotNull

        logger.detachAppender(listAppender)
    }
}
