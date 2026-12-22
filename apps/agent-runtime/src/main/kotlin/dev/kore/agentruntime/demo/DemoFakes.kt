package dev.kore.agentruntime.demo

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.api.CallerResolver
import dev.kore.agentruntime.api.CallerUnknown
import dev.kore.agentruntime.identity.IdentityAnswer
import dev.kore.agentruntime.identity.IdentityRequest
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.concurrent.CopyOnWriteArrayList
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Primary
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

class DemoClock : Clock() {
    @Volatile
    private var ahead: Duration = Duration.ZERO

    fun advance(by: Duration) {
        ahead = ahead.plus(by)
    }

    override fun instant(): Instant = Instant.now().plus(ahead)

    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this
}

class DemoJournal {
    val entries = CopyOnWriteArrayList<String>()
}

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = ["agent-runtime.demo"], havingValue = "true")
class DemoFakes {
    @Bean
    @Primary
    fun demoClock(): DemoClock = DemoClock()

    @Bean
    fun demoJournal(): DemoJournal = DemoJournal()

    @Bean
    @Primary
    fun demoCallerResolver(): CallerResolver = CallerResolver { request ->
        val id = request.getHeader("X-Demo-Caller") ?: throw CallerUnknown()
        val suborg = request.getHeader("X-Demo-Suborg") ?: throw CallerUnknown()
        Caller(id, suborg, emptySet())
    }

    @Bean
    fun demoArchivePort(journal: DemoJournal): ArchivePort = ArchivePort { record ->
        val id = record.spec.id
        journal.entries += "archive confirmed for $id"
        ArchiveResult.Confirmed("https://archive.invalid/$id/transcript", "https://archive.invalid/$id/telemetry")
    }

    @Bean
    fun demoWorkerIdentityPort(journal: DemoJournal): WorkerIdentityPort = object : WorkerIdentityPort {
        override fun issue(request: IdentityRequest): IdentityAnswer {
            val workerIdentityId = "demo-worker-${request.sandboxId}"
            journal.entries += "identity issued $workerIdentityId"
            return IdentityAnswer.Issued(workerIdentityId, request.egress, request.secrets, request.expiresAt)
        }

        override fun revoke(workerIdentityId: String) {
            journal.entries += "identity revoked $workerIdentityId"
        }
    }
}

@RestController
@ConditionalOnProperty(name = ["agent-runtime.demo"], havingValue = "true")
class DemoController(private val clock: DemoClock, private val journal: DemoJournal) {
    @PostMapping("/demo/clock")
    fun advance(@RequestParam hours: Long): Map<String, String> {
        clock.advance(Duration.ofHours(hours))
        return mapOf("now" to clock.instant().toString())
    }

    @GetMapping("/demo/journal")
    fun journal(): List<String> = journal.entries.toList()
}
