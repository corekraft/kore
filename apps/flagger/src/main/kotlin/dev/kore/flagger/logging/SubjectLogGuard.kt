package dev.kore.flagger.logging

import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.turbo.TurboFilter
import ch.qos.logback.core.spi.FilterReply
import org.slf4j.Marker

class SubjectLogGuard : TurboFilter() {
    override fun decide(
        marker: Marker?,
        logger: Logger?,
        level: Level?,
        format: String?,
        params: Array<out Any?>?,
        t: Throwable?,
    ): FilterReply {
        val name = logger?.name
        val belowInfo = level != null && !level.isGreaterOrEqual(Level.INFO)
        return if (belowInfo && name in GUARDED) FilterReply.DENY else FilterReply.NEUTRAL
    }

    private companion object {
        val GUARDED =
            setOf(
                "org.springframework.web.method.HandlerMethod",
                "org.springframework.web.servlet.mvc.method.annotation.RequestResponseBodyMethodProcessor",
            )
    }
}
