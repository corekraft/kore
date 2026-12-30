package dev.kore.agentruntime.config

import dev.kore.agentruntime.access.PersonValues
import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.admission.LocalAdmission
import dev.kore.agentruntime.api.CallerResolver
import dev.kore.agentruntime.api.CallerUnknown
import dev.kore.agentruntime.api.PersonRefusalAudit
import dev.kore.agentruntime.api.PlatformTokenCallers
import dev.kore.agentruntime.cluster.KubernetesApi
import dev.kore.agentruntime.cluster.KubernetesSandboxCluster
import dev.kore.agentruntime.cluster.RestKubernetesApi
import dev.kore.agentruntime.consent.Consent
import dev.kore.agentruntime.consent.ConsentLedger
import dev.kore.agentruntime.consent.ConsentWork
import dev.kore.agentruntime.flags.CALLER_TOKENS
import dev.kore.agentruntime.flags.CLUSTER_SUBJECT
import dev.kore.agentruntime.flags.FlagManifest
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.FlaggerSource
import dev.kore.agentruntime.flags.KEY_SET_TIME_LIMIT
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.RESUME_WAITS
import dev.kore.agentruntime.flags.START_WAITS
import dev.kore.agentruntime.flags.SUBSTRATE
import dev.kore.agentruntime.flags.WARM_POOL_SUBJECT
import dev.kore.agentruntime.identity.GrantsSignIn
import dev.kore.agentruntime.identity.GrantsWorkerIdentityPort
import dev.kore.agentruntime.identity.HttpGrantsTransport
import dev.kore.agentruntime.identity.NO_GRANTS_SIGN_IN
import dev.kore.agentruntime.identity.ServiceAccountGrantsSignIn
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.identity.grantsHttpClient
import dev.kore.agentruntime.result.GitHubHosts
import dev.kore.agentruntime.result.HttpGitHubTransport
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.CredentialFilter
import dev.kore.agentruntime.sandbox.NoArchiveAdapter
import dev.kore.agentruntime.sandbox.NoFilter
import dev.kore.agentruntime.sandbox.NoResults
import dev.kore.agentruntime.sandbox.ResultsPort
import dev.kore.agentruntime.sandbox.ExpirySweeper
import dev.kore.agentruntime.sandbox.ServiceHistory
import dev.kore.agentruntime.sandbox.signInFor
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.SignInPort
import dev.kore.agentruntime.sandbox.WarmPool
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.undercurrent.ReportLog
import dev.kore.agentruntime.undercurrent.SandboxReports
import dev.kore.agentruntime.undercurrent.UndercurrentReportPort
import dev.kore.agentruntime.substrate.AteProcess
import dev.kore.agentruntime.substrate.HistoryFile
import dev.kore.agentruntime.substrate.RouterChannel
import dev.kore.agentruntime.substrate.RouterTls
import dev.kore.agentruntime.substrate.SandboxRecordFiles
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import dev.kore.agentruntime.substrate.withTemplateFile
import dev.kore.agentruntime.work.GitHubTicketSources
import dev.kore.agentruntime.work.StoredTicketWork
import dev.kore.agentruntime.work.TicketSources
import dev.kore.agentruntime.work.TicketWork
import jakarta.servlet.http.HttpServletRequest
import java.io.File
import java.nio.file.Path
import java.time.Clock
import java.util.UUID
import java.util.concurrent.Executors
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Conditional
import org.springframework.context.annotation.Configuration

private const val CALLERS_OFF = "The service cannot tell who calls, because its caller check is off. Ask the " +
    "owner of agent-runtime to set agent-runtime.caller-tokens.issuer and jwk-set-uri, and to turn on the flag " +
    "$CALLER_TOKENS."

@Configuration(proxyBeanMethods = false)
class AgentRuntimeConfiguration {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    @Bean
    fun flagSource(settings: AgentRuntimeSettings): FlagSource {
        if (settings.flagger.baseUrl.isNotBlank()) {
            check(settings.flagsFile.isBlank()) {
                "Set agent-runtime.flags-file or agent-runtime.flagger.base-url, not both: the service reads its " +
                    "flags from one source. Remove one of the two."
            }
            return FlaggerSource(settings.flagger.baseUrl, settings.flagger.keyFile)
        }
        val bundled = FlagManifest.bundled()
        val flags = if (settings.flagsFile.isBlank()) bundled else bundled.overriddenBy(Path.of(settings.flagsFile))
        LoggerFactory.getLogger(AgentRuntimeConfiguration::class.java).info("flags at start: {}", flags.states())
        flags.requireCallerCheck()
        return flags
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
            check(!flags.isOn(SANDBOX_API, CLUSTER_SUBJECT)) {
                "The flag $SANDBOX_API is on and the flag $SUBSTRATE is off, and the service starts agent sandboxes " +
                    "only on Substrate. Turn $SUBSTRATE on, or turn $SANDBOX_API off."
            }
            return KubernetesSandboxCluster(api, settings)
        }
        val substrate = settings.substrate.withTemplateFile()
        check(substrate.kubeconfig.isNotBlank()) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.kubeconfig is not set. " +
                "Set it to a kubeconfig of the cluster that runs Substrate; the default kubeconfig is never used."
        }
        check(Regex("[^:/]+:[0-9]{1,5}").matches(substrate.router)) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.router is not set to host:port. " +
                "Set it to the host:port of atenet-router; commands go only through it."
        }
        check(Regex("[^:/]+:[0-9]{1,5}").matches(substrate.endpoint)) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.endpoint is not set to host:port. " +
                "Set it to the host:port of the Substrate API; without it kubectl-ate opens a port forward."
        }
        check(File(substrate.tokenFile).let { substrate.tokenFile.isNotBlank() && it.isFile && it.canRead() }) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.token-file names no readable file. " +
                "Set it to the mounted token of the service; without it kubectl-ate takes the token of another account."
        }
        check(substrate.atespace.isNotBlank()) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.atespace is not set. " +
                "Set it to the name of an atespace that exists in Substrate."
        }
        check(substrate.template.isNotBlank()) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.template is not set. " +
                "Set it to the name of an actor template that exists in Substrate."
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
        val outside = settings.expiry.outsideItsLimit()
        check(outside == null) {
            "The flag $SUBSTRATE is on and $outside. A sign-in must not live longer than the decision records allow."
        }
        val tls = RouterTls(substrate.router, substrate.routerCredentials, substrate.routerCa)
        val startWaits = { flags.isOn(START_WAITS, CLUSTER_SUBJECT) }
        val resumeWaits = { flags.isOn(RESUME_WAITS, CLUSTER_SUBJECT) }
        val channel = RouterChannel(tls::open, substrate.router.substringBeforeLast(':'), substrate, startWaits)
        val records = SandboxRecordFiles(Path.of(substrate.records))
        return SubstrateSandboxCluster(AteProcess(substrate), substrate, records, channel, resumeWaits)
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
    ): WarmPool = WarmPool(cluster, settings, clock, ids, admission) {
        cluster.servesStarts && flags.isOn(SANDBOX_API, WARM_POOL_SUBJECT)
    }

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
        flags: FlagSource,
        person: PersonValues,
        credentialFilter: ObjectProvider<CredentialFilter>,
        reports: SandboxReports,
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
        results = results.getIfAvailable { NoResults },
        flags = flags,
        personClientId = person.clientId,
        credentialFilter = credentialFilter.getIfAvailable { NoFilter },
        reports = reports,
    )

    @Bean
    fun sandboxReports(flags: FlagSource, clock: Clock, settings: AgentRuntimeSettings): SandboxReports {
        val logger = LoggerFactory.getLogger("dev.kore.agentruntime.undercurrent")
        return SandboxReports(
            port = UndercurrentReportPort(settings.undercurrent.base, settings.undercurrent.tokenFile),
            flags = flags,
            clock = clock,
            runs = Executors.newSingleThreadExecutor { Thread.ofVirtual().name("sandbox-reports").unstarted(it) },
            log =
                object : ReportLog {
                    override fun warn(message: String) = logger.warn(message)

                    override fun error(message: String, cause: Throwable) = logger.error(message, cause)
                },
        )
    }

    @Bean
    fun expirySweeper(
        service: SandboxService,
        settings: AgentRuntimeSettings,
        clock: Clock,
        reports: SandboxReports,
        ticketWork: ObjectProvider<TicketWork>,
    ): ExpirySweeper = ExpirySweeper(service, settings, clock, reports, ticketWork.getIfAvailable())

    @Bean
    fun ticketSources(person: PersonValues): TicketSources {
        val hosts = GitHubHosts.PUBLIC
        return GitHubTicketSources(
            HttpGitHubTransport(hosts.api, hosts),
            HttpGitHubTransport(hosts.source, hosts),
            person.ownerLogin,
        )
    }

    @Bean
    fun ticketWork(
        cluster: SandboxCluster,
        settings: AgentRuntimeSettings,
        sources: TicketSources,
    ): TicketWork? {
        val relay = (cluster as? SubstrateSandboxCluster)?.workRelay() ?: return null
        val log = LoggerFactory.getLogger(AgentRuntimeConfiguration::class.java)
        return StoredTicketWork(Path.of(settings.substrate.records), sources, relay) { sandbox, text ->
            log.warn("The work of the sandbox {} stopped because a secret is in the result of the ticket: {}", sandbox, text)
        }
    }

    @Bean
    fun consentWork(settings: AgentRuntimeSettings, clock: Clock, person: PersonValues): ConsentWork? {
        val consent = Consent.read(settings.consentFile) ?: return null
        check(consent.person == person.subject) {
            "The consent ${consent.number} names a person other than the person of agent-runtime.person. " +
                "Name the person of agent-runtime.person in the consent, so that only that person can stop it."
        }
        check(settings.substrate.records.isNotBlank()) {
            "agent-runtime.consent-file names a consent, and agent-runtime.substrate.records is not set. " +
                "Set it to a directory on a volume that stays when the service stops, so the service keeps the count of the consent."
        }
        val ledger = ConsentLedger(Path.of(settings.substrate.records, "consent"), consent, clock)
        return ConsentWork(consent, ledger)
    }

    @Bean
    @Conditional(GrantsSignInCondition::class)
    fun grantsSignIn(settings: AgentRuntimeSettings): GrantsSignIn {
        val grants = settings.grants
        check(grants.realmTokenUrl.isNotBlank()) {
            "agent-runtime.grants.client-id has a value, so agent-runtime.grants.realm-token-url must be set. " +
                "Set it to the token endpoint of the realm, such as https://<host>/realms/platform/protocol/openid-connect/token."
        }
        check(grants.realmTokenUrl.startsWith("https://")) {
            "agent-runtime.grants.realm-token-url is ${grants.realmTokenUrl}. Set it to an https address of the realm, " +
                "because each call carries a client assertion."
        }
        check(grants.realmCaFile.isNotBlank()) {
            "agent-runtime.grants.client-id has a value, so agent-runtime.grants.realm-ca-file must be set. " +
                "Set it to the PEM file of the certificate authority of the realm, mounted in the pod."
        }
        return ServiceAccountGrantsSignIn(
            realmTokenUrl = grants.realmTokenUrl,
            clientId = grants.clientId,
            tokenFile = grants.tokenFile,
            scope = grants.scope.ifBlank { null },
            client = grantsHttpClient(grants.realmCaFile, "agent-runtime.grants.realm-ca-file"),
            clock = Clock.systemUTC(),
        )
    }

    @Bean
    @Conditional(GrantsWorkerIdentityCondition::class)
    fun grantsWorkerIdentity(
        settings: AgentRuntimeSettings,
        signIns: ObjectProvider<GrantsSignIn>,
    ): WorkerIdentityPort {
        val grants = settings.grants
        val signIn = signIns.getIfAvailable() ?: NO_GRANTS_SIGN_IN
        val client = grantsHttpClient(grants.caFile, "agent-runtime.grants.ca-file")
        return GrantsWorkerIdentityPort(HttpGrantsTransport(grants.baseUrl, client), signIn)
    }

    @Bean
    fun personValues(
        @Value("\${agent-runtime.person.client-id:}") clientId: String,
        @Value("\${agent-runtime.person.directory:/etc/agent-runtime/person}") directory: String,
    ): PersonValues = PersonValues.read(clientId, Path.of(directory))

    @Bean
    fun personRefusalAudit(callers: CallerResolver): PersonRefusalAudit = PersonRefusalAudit(callers)

    @Bean
    fun callerResolver(
        flags: FlagSource,
        @Value("\${agent-runtime.caller-tokens.issuer:}") issuer: String,
        @Value("\${agent-runtime.caller-tokens.jwk-set-uri:}") jwkSetUri: String,
        person: PersonValues,
    ): CallerResolver {
        if (issuer.isBlank() && jwkSetUri.isBlank()) return CallerResolver { throw CallerUnknown(CALLERS_OFF) }
        check(issuer.isNotBlank() && jwkSetUri.isNotBlank()) {
            "Set both agent-runtime.caller-tokens.issuer, the URL of the realm platform, and jwk-set-uri, or neither."
        }
        val admit = { id: String -> if (!flags.isOn(CALLER_TOKENS, id)) throw CallerUnknown(CALLERS_OFF) }
        val keySetLimits = flags.isOn(KEY_SET_TIME_LIMIT, CLUSTER_SUBJECT)
        val tokens = PlatformTokenCallers.of(issuer, jwkSetUri, person, keySetLimits) { admit(person.clientId) }
        return object : CallerResolver {
            override fun resolve(request: HttpServletRequest) = tokens.resolve(request).also { admit(it.id) }

            override fun isPerson(request: HttpServletRequest) = tokens.isPerson(request)

            override fun isFromPersonClient(request: HttpServletRequest) = tokens.isFromPersonClient(request)
        }
    }
}
