package dev.kore.agentruntime.config

import dev.kore.agentruntime.result.AppToken
import dev.kore.agentruntime.result.GitHubApp
import dev.kore.agentruntime.result.GitHubHoldingRepository
import dev.kore.agentruntime.result.GitHubHosts
import dev.kore.agentruntime.result.HoldingPush
import dev.kore.agentruntime.result.HttpGitHubTransport
import dev.kore.agentruntime.result.MemoryWorkStore
import dev.kore.agentruntime.result.RelayClient
import dev.kore.agentruntime.result.RelayTransport
import dev.kore.agentruntime.result.ResultCheck
import dev.kore.agentruntime.result.SourceReader
import dev.kore.agentruntime.result.TicketReader
import dev.kore.agentruntime.result.TicketWork
import dev.kore.agentruntime.result.TrustedAccounts
import dev.kore.agentruntime.result.WorkFile
import dev.kore.agentruntime.result.WorkRecords
import dev.kore.agentruntime.result.WorkRefusal
import dev.kore.agentruntime.result.WorkRefused
import dev.kore.agentruntime.result.WorkSandboxes
import dev.kore.agentruntime.sandbox.ResultsPort
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxExpired
import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.sandbox.ServiceHistory
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.Scheduled
import java.nio.file.Path
import java.time.Clock
import java.util.concurrent.TimeUnit

private const val NO_TICKETS =
    "blocked: only an agent sandbox on Substrate takes a ticket; ask the owner of agent-runtime"

internal class ServiceSandboxes(private val service: SandboxService) : WorkSandboxes {
    override fun countAsWork(sandboxId: String) = service.touch(sandboxId)

    override fun isGone(sandboxId: String): Boolean =
        try {
            service.get(sandboxId).state == SandboxState.GONE
        } catch (_: SandboxNotFound) {
            true
        } catch (_: SandboxExpired) {
            true
        }
}

class ResultSweep(private val work: TicketWork) {
    @Scheduled(fixedDelayString = "\${agent-runtime.expiry.sweep-seconds}", timeUnit = TimeUnit.SECONDS)
    fun sweep() = work.takeResults()
}

private fun yesOrNo(set: Boolean) = if (set) "yes" else "no"

@Configuration(proxyBeanMethods = false)
class TicketWorkConfiguration {
    private val log = LoggerFactory.getLogger(TicketWorkConfiguration::class.java)

    @Bean
    fun workRecords(
        cluster: SandboxCluster,
        settings: AgentRuntimeSettings,
        clock: Clock,
    ): WorkRecords {
        if (cluster !is SubstrateSandboxCluster) return WorkRecords(MemoryWorkStore(), clock)
        return WorkRecords(WorkFile(Path.of(settings.substrate.records, "work", "work.json")), clock)
    }

    @Bean
    fun ticketWork(
        service: SandboxService,
        cluster: SandboxCluster,
        settings: AgentRuntimeSettings,
        clock: Clock,
        history: ServiceHistory,
        records: WorkRecords,
        hosts: ObjectProvider<GitHubHosts>,
    ): TicketWork {
        val github = settings.github
        log.info("GitHub App id set: {}", yesOrNo(github.appId.isNotBlank()))
        log.info("GitHub installation id set: {}", yesOrNo(github.installationId.isNotBlank()))
        val reach = hosts.getIfAvailable { GitHubHosts.PUBLIC }
        val app = GitHubApp(github.appId, github.installationId, github.holdingRepository.substringAfter('/'))
        val asTheApp = { bearer: String -> HttpGitHubTransport(reach.api) { bearer } }
        val namespaceFile = Path.of(settings.kubernetes.tokenFile).resolveSibling("namespace")
        val token = AppToken(Path.of(github.keyFile), app, asTheApp, clock, namespaceFile)
        val read = HttpGitHubTransport(reach.api)
        val write = HttpGitHubTransport(reach.api) { token.current() }
        val relay =
            cluster as? RelayTransport
                ?: RelayTransport { _, _, _, _, _ -> throw SandboxActionUnavailable(NO_TICKETS) }
        return TicketWork(
            TicketReader(read, TrustedAccounts(github.ownerLogin)),
            SourceReader(read, HttpGitHubTransport(reach.source)),
            RelayClient(relay),
            HoldingPush(GitHubHoldingRepository(write, github.holdingRepository), ResultCheck()),
            history,
            records,
            github.holdingRepository,
            ServiceSandboxes(service),
        ) {
            if (listOf(github.holdingRepository, github.appId, github.installationId).any { it.isBlank() }) {
                throw WorkRefused(WorkRefusal.HOLDING_NOT_SET.name, WorkRefusal.HOLDING_NOT_SET.nextStep)
            }
            token.requireKey()
        }
    }

    @Bean
    fun resultSweep(work: TicketWork): ResultSweep = ResultSweep(work)

    @Bean
    fun lastRead(work: ObjectProvider<TicketWork>): ResultsPort = ResultsPort { work.getObject().readLast(it) }
}
