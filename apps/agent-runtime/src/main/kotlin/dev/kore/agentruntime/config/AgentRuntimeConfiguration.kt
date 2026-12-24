package dev.kore.agentruntime.config

import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.admission.LocalAdmission
import dev.kore.agentruntime.api.CallerResolver
import dev.kore.agentruntime.api.CallerUnknown
import dev.kore.agentruntime.api.PlatformTokenCallers
import dev.kore.agentruntime.cluster.KubernetesApi
import dev.kore.agentruntime.cluster.KubernetesSandboxCluster
import dev.kore.agentruntime.cluster.RestKubernetesApi
import dev.kore.agentruntime.flags.CALLER_TOKENS
import dev.kore.agentruntime.flags.CLUSTER_SUBJECT
import dev.kore.agentruntime.flags.FlagManifest
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.FlaggerSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.SUBSTRATE
import dev.kore.agentruntime.flags.WARM_POOL_SUBJECT
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ExpirySweeper
import dev.kore.agentruntime.sandbox.NoArchiveAdapter
import dev.kore.agentruntime.sandbox.ResultsPort
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.ServiceHistory
import dev.kore.agentruntime.sandbox.SignInPort
import dev.kore.agentruntime.sandbox.WarmPool
import dev.kore.agentruntime.sandbox.signInFor
import dev.kore.agentruntime.sandbox.withoutOutput
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.substrate.AteProcess
import dev.kore.agentruntime.substrate.HistoryFile
import dev.kore.agentruntime.substrate.RouterChannel
import dev.kore.agentruntime.substrate.RouterTls
import dev.kore.agentruntime.substrate.SandboxRecordFiles
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import java.io.File
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.util.UUID
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

private const val CALLERS_OFF = "The service cannot tell who calls, because its caller check is off. Ask the " +
    "owner of agent-runtime to set agent-runtime.caller-tokens.issuer and jwk-set-uri, and to turn on the flag " +
    "$CALLER_TOKENS."

private const val LEFT_RECORDS_NEXT = "Turn the flag on again. If you cannot, stop and ask agent-runtime. " +
    "End their sessions in the account settings."

private fun markedOrUnreadable(directory: Path): List<String> {
    val files = SandboxRecordFiles(directory)
    return files.all().filter { it.spec.signIn }.map { it.spec.id } + files.unreadable()
}

internal fun alarmLeftRecords(records: String, leftIn: (Path) -> List<String> = ::markedOrUnreadable) {
    val directory = records.takeIf { it.isNotBlank() }?.let { Path.of(it) }?.takeIf { Files.isDirectory(it) } ?: return
    val log = LoggerFactory.getLogger(AgentRuntimeConfiguration::class.java)
    val left = try {
        leftIn(directory)
    } catch (failed: RuntimeException) {
        log.error(
            "ALARM: the flag {} is off, and the service cannot read the records in {}: {}. {}",
            SUBSTRATE,
            directory,
            withoutOutput(failed),
            LEFT_RECORDS_NEXT,
        )
        return
    }
    if (left.isEmpty()) return
    log.error(
        "ALARM: the flag {} is off, so the service ends none of the agent sandboxes of these records in {}: {}. " +
            "A person can have signed in there. {}",
        SUBSTRATE,
        directory,
        left.joinToString(),
        LEFT_RECORDS_NEXT,
    )
}

@Configuration(proxyBeanMethods = false)
class AgentRuntimeConfiguration {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    @Bean
    fun flagSource(settings: AgentRuntimeSettings): FlagSource =
        if (settings.flagger.baseUrl.isBlank()) {
            FlagManifest.bundled()
        } else {
            FlaggerSource(settings.flagger.baseUrl, settings.flagger.keyFile)
        }

    @Bean
    fun sandboxIds(): SandboxIds = object : SandboxIds {
        override fun next(): String = UUID.randomUUID().toString()
    }

    @Bean
    fun kubernetesApi(settings: AgentRuntimeSettings): KubernetesApi =
        RestKubernetesApi(settings.kubernetes.baseUrl, settings.kubernetes.tokenFile)

    @Bean
    fun sandboxCluster(api: KubernetesApi, settings: AgentRuntimeSettings, flags: FlagSource): SandboxCluster {
        if (!flags.isOn(SUBSTRATE, CLUSTER_SUBJECT)) {
            alarmLeftRecords(settings.substrate.records)
            return KubernetesSandboxCluster(api, settings)
        }
        val substrate = settings.substrate
        check(substrate.kubeconfig.isNotBlank()) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.kubeconfig is not set. " +
                "Set it to a kubeconfig of the cluster that runs Substrate; the default kubeconfig is never used."
        }
        check(Regex("[^:/]+:[0-9]{1,5}").matches(substrate.router)) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.router is not set to host:port. " +
                "Set it to the host:port of atenet-router; commands go only through it."
        }
        val files = listOf("router-credentials" to substrate.routerCredentials, "router-ca" to substrate.routerCa)
        files.forEach { (setting, path) ->
            check(File(path).let { path.isNotBlank() && it.isFile && it.canRead() }) {
                "The flag $SUBSTRATE is on and agent-runtime.substrate.$setting names no readable file. " +
                    "Set it to the PEM file of the mounted volume."
            }
        }
        check(substrate.records.isNotBlank() && File(substrate.records).let { it.isDirectory && it.canWrite() }) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.records names no writable directory. " +
                "Set it to a directory on a volume that stays when the service stops."
        }
        val tls = RouterTls(substrate.router, substrate.routerCredentials, substrate.routerCa)
        val channel = RouterChannel(tls::open, substrate.router.substringBeforeLast(':'), substrate)
        val records = SandboxRecordFiles(Path.of(substrate.records))
        return SubstrateSandboxCluster(AteProcess(substrate), substrate, records, channel)
    }

    @Bean
    fun admissionPort(): AdmissionPort = LocalAdmission()

    @Bean
    fun warmPool(
        cluster: SandboxCluster,
        settings: AgentRuntimeSettings,
        clock: Clock,
        ids: SandboxIds,
        admission: AdmissionPort,
        flags: FlagSource,
    ): WarmPool = WarmPool(cluster, settings, clock, ids, admission) { flags.isOn(SANDBOX_API, WARM_POOL_SUBJECT) }

    @Bean
    fun serviceHistory(cluster: SandboxCluster, settings: AgentRuntimeSettings): ServiceHistory {
        if (cluster !is SubstrateSandboxCluster) return ServiceHistory()
        return ServiceHistory(HistoryFile(Path.of(settings.substrate.records, "history", "history.json")))
    }

    @Bean
    fun sandboxService(
        cluster: SandboxCluster,
        settings: AgentRuntimeSettings,
        clock: Clock,
        ids: SandboxIds,
        archive: ObjectProvider<ArchivePort>,
        pool: WarmPool,
        admission: AdmissionPort,
        identity: ObjectProvider<WorkerIdentityPort>,
        signIns: ObjectProvider<SignInPort>,
        results: ObjectProvider<ResultsPort>,
        notices: ServiceHistory,
    ): SandboxService = SandboxService(
        cluster,
        settings,
        clock,
        ids,
        archive.getIfAvailable { NoArchiveAdapter },
        pool,
        admission,
        identity = identity.getIfAvailable(),
        signIns = signIns.getIfAvailable { signInFor(cluster) },
        history = notices,
        results = results.getIfAvailable { ResultsPort { false } },
    )

    @Bean
    fun expirySweeper(service: SandboxService, settings: AgentRuntimeSettings, clock: Clock): ExpirySweeper =
        ExpirySweeper(service, settings, clock)

    @Bean
    fun callerResolver(
        flags: FlagSource,
        @Value("\${agent-runtime.caller-tokens.issuer:}") issuer: String,
        @Value("\${agent-runtime.caller-tokens.jwk-set-uri:}") jwkSetUri: String,
    ): CallerResolver {
        if (issuer.isBlank() && jwkSetUri.isBlank()) return CallerResolver { throw CallerUnknown(CALLERS_OFF) }
        check(issuer.isNotBlank() && jwkSetUri.isNotBlank()) {
            "Set both agent-runtime.caller-tokens.issuer, the URL of the realm platform, and jwk-set-uri, or neither."
        }
        val tokens = PlatformTokenCallers.of(issuer, jwkSetUri)
        return CallerResolver { request ->
            tokens.resolve(request).also { if (!flags.isOn(CALLER_TOKENS, it.id)) throw CallerUnknown(CALLERS_OFF) }
        }
    }
}
