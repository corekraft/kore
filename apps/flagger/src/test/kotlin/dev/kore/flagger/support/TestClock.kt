package dev.kore.flagger.support

import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset

class MutableClock : Clock() {
    @Volatile private var offset: Duration = Duration.ZERO

    fun advance(by: Duration) {
        offset = offset.plus(by)
    }

    fun reset() {
        offset = Duration.ZERO
    }

    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = Instant.now().plus(offset)
}

@TestConfiguration
class TestClock {
    @Bean
    @Primary
    fun mutableClock(): MutableClock = MutableClock()
}
