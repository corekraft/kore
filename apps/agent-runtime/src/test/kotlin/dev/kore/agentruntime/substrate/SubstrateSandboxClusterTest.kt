package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.AdmissionRefused
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxFiles
import dev.kore.agentruntime.sandbox.SandboxFilesNotWritten
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.sandbox.SandboxTerminal
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import dev.kore.agentruntime.work.RelayState
import java.io.ByteArrayInputStream
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

internal class FakeAte : AteCommand {
    val actors = linkedMapOf<String, String>()
    val calls = mutableListOf<String>()
    val broken = mutableSetOf<String>()
    val lostAnswers = mutableSetOf<String>()
    var garbled = false
    var refused = false
    val unanswered = mutableSetOf<String>()
    val timedOut = mutableSetOf<String>()
    val policies = linkedMapOf<String, String>()
    var livePolicy: String? = null
    var policyAfterResume: String? = null

    override fun run(arguments: List<String>): AteResult {
        calls += arguments.joinToString(" ").replace(Regex("-f \\S+"), "-f <manifest>")
        val (verb, kind) = arguments
        assertEquals(listOf("-a", "trial-space"), arguments.dropWhile { it != "-a" }.take(2))
        val name = arguments[2].takeUnless { it == "-a" }
        if (refused) return failed("failed to $verb actor: rpc error: code = PermissionDenied desc = no")
        if (kind == "egress-policy") return policy(verb, checkNotNull(name), arguments)
        assertEquals("actor", kind)
        if (garbled && verb == "get") return AteResult(0, "not json", "")
        if (verb == "get" && name in unanswered) return failed("failed to get actor: rpc error: code = Unavailable")
        if (verb == "get" && name in timedOut) {
            return AteResult(1, "planted-secret-stdout", "planted-secret-stderr\nError: no answer after 120 seconds", true)
        }
        if (verb in broken) return failed("failed to $verb actor: rpc error: code = Unavailable desc = no answer")
        if (verb == "create") {
            if (actors.containsKey(name)) {
                return failed("failed to create actor: rpc error: code = AlreadyExists desc = Actor $name already exists")
            }
            actors[checkNotNull(name)] = "ACTOR_STATE_SUSPENDED"
            if (verb in lostAnswers) return failed("failed to create actor: rpc error: code = DeadlineExceeded")
            return AteResult(0, "ATESPACE  NAME\n", "")
        }
        if (name != null && !actors.containsKey(name)) {
            return failed("failed to $verb actor: rpc error: code = NotFound desc = Actor trial-space/$name not found")
        }
        return when (verb) {
            "resume" -> AteResult(0, "ATESPACE  NAME\n", "").also {
                actors[checkNotNull(name)] = "ACTOR_STATE_RUNNING"
                livePolicy = policyAfterResume ?: livePolicy
            }
            "suspend" -> AteResult(0, "ATESPACE  NAME\n", "").also { actors[checkNotNull(name)] = "ACTOR_STATE_SUSPENDED" }
            "delete" -> AteResult(0, "actor \"$name\" deleted\n", "").also { actors.remove(name) }
            else -> AteResult(0, if (name == null) listed() else json(name), "")
        }
    }

    private fun failed(message: String) = AteResult(1, "", "Error: $message\n")

    private fun policy(verb: String, name: String, arguments: List<String>): AteResult {
        val call = "failed to $verb egress policy for actor \"$name\": rpc error: code ="
        if ("$verb egress-policy" in broken) return failed("$call Unavailable desc = no answer")
        if (verb == "create") {
            if (name !in actors) return failed("$call FailedPrecondition desc = parent Actor does not exist")
            if (name in policies) return failed("$call AlreadyExists desc = EgressPolicy already exists")
            policies[name] = Files.readString(Path.of(arguments[arguments.indexOf("-f") + 1]))
            return AteResult(0, "", "")
        }
        val live = livePolicy ?: policies[name].orEmpty()
        val none = "actor \"$name\" in atespace \"trial-space\" has no egress policy\n"
        return AteResult(0, live, if (live.isEmpty()) none else "")
    }

    private fun listed() =
        if (actors.isEmpty()) "{}" else """{"actors": [${actors.keys.joinToString { json(it) }}]}"""

    private fun json(name: String) =
        """{"metadata": {"name": "$name"}, "status": {"state": "${actors[name]}"}}"""
}

@ExtendWith(OutputCaptureExtension::class)
class SubstrateSandboxClusterTest {
    private val ate = FakeAte()
    private var installed = CommandResult("Claude Code 2.1.357 is at /home/agent/.local/bin/claude.\n", "", 0)
    private val recordsDirectory = Files.createTempDirectory(shared, "records")
    private val records = SandboxRecordFiles(recordsDirectory)
    private val settings = AgentRuntimeSettings.Substrate(
        atespace = "trial-space",
        template = "shell-template",
        vcpu = 2,
        memoryGiB = 1,
    )
    private val cluster = SubstrateSandboxCluster(ate, settings, records, ActorChannel { actor, command ->
        ate.calls += "in $actor: $command"
        installed
    })
    private val install = "in sandbox-7: /usr/bin/python3 -I /usr/local/lib/kore/install_claude.py"
    private val started = Instant.parse("2026-12-22T22:00:00Z")

    private fun spec(
        id: String,
        suborg: String = "factory",
        size: String = "standard",
        services: List<String> = emptyList(),
        grant: String? = null,
    ) = SandboxSpec(
        id,
        suborg,
        "agent-runtime",
        "agent-runtime",
        "trial",
        SandboxSize(size, 4, 4),
        services = services,
        grant = grant,
    )

    private val confined = listOf(
        "create egress-policy sandbox-7 -a trial-space -f <manifest>",
        "get egress-policy sandbox-7 -a trial-space -o json",
    )

    private val hosts = listOf("api.anthropic.com", "claude.ai", "platform.claude.com", "downloads.claude.ai")

    private fun rule(names: List<String> = hosts, kind: String = "tlsPassthrough", ports: String = "\"numbers\":[443]") =
        """{"$kind":{"hostnames":[${names.joinToString(",") { "\"$it\"" }}],"ports":{$ports}}}"""

    private fun policyOf(vararg rules: String) =
        """{"metadata":{"atespace":"trial-space","name":"default"},"rules":[${rules.joinToString(",")}]}"""

    private val others = listOf(
        "",
        policyOf(),
        policyOf(rule(hosts + "example.com")),
        policyOf(rule(hosts.drop(1))),
        policyOf(rule(listOf("*"))),
        policyOf(rule(ports = "\"numbers\":[443,80]")),
        policyOf(rule(ports = "\"numbers\":[8443]")),
        policyOf(rule(ports = "\"all\":{}")),
        policyOf(rule(kind = "https")),
        policyOf(rule(), rule(listOf("example.com"))),
    )

    @Test
    fun `the actor gets a policy for exactly the listed hosts on port 443`() {
        cluster.create(spec("7"), "session-1", started)

        assertEquals(policyOf(rule()), ate.policies["sandbox-7"])
    }

    @Test
    fun `the actor with one grant gets the listed hosts and one http rule for the grant with its header and uri`() {
        cluster.create(spec("7", grant = "made-up-payments"), "session-1", started)

        assertEquals(
            policyOf(
                rule(),
                """{"http":{"hostnames":["recording-api.kore-credential-provider.svc"],"ports":{"numbers":[80]},""" +
                    """"effects":{"replaceHeaders":[{"header":"Authorization","prefix":"Bearer ",""" +
                    """"credentialUri":"ate-secret://kore/factory/made-up-payments"}]}}}""",
            ),
            ate.policies["sandbox-7"],
        )
    }

    @Test
    fun `the record of a sandbox with one grant holds the grant name and no value, and the policy holds the uri only`() {
        cluster.create(spec("7", grant = "made-up-payments"), "session-1", started)

        val stored = Files.list(recordsDirectory).use { it.toList() }.single()
        val text = Files.readString(stored)

        assertTrue("\"grant\":\"made-up-payments\"" in text, text)
        assertFalse("\"value\"" in text, text)
        assertFalse("Bearer" in text, text)
        assertTrue("ate-secret://kore/factory/made-up-payments" in checkNotNull(ate.policies["sandbox-7"]))
    }

    @Test
    fun `a command is refused when the live policy lacks the grant rule, and the refusal names both lists`() {
        cluster.create(spec("7", grant = "made-up-payments"), "session-1", started)
        ate.livePolicy = policyOf(rule())

        val failed = assertThrows(SubstrateFailed::class.java) { cluster.run("7", "date") }

        assertTrue("sandbox-egress-hosts.txt and sandbox-grants.yaml" in failed.message.orEmpty(), failed.message)
        assertTrue(ate.calls.none { it.startsWith("in sandbox-7: date") }, ate.calls.toString())
    }

    @Test
    fun `a start that cannot set or read the policy fails, and the actor never runs`() {
        for (call in listOf("create egress-policy", "get egress-policy")) {
            ate.broken += call

            val failed = assertThrows(SubstrateFailed::class.java) { cluster.create(spec("7"), "session-1", started) }

            val message = failed.message.orEmpty()
            assertTrue("may create and get egress policies in the atespace trial-space" in message, message)
            assertFalse("kubectl-ate get" in message, message)
            assertTrue(ate.calls.none { it.startsWith("resume") }, call)
            assertTrue(ate.actors.isEmpty(), call)
            ate.broken.clear()
            ate.policies.clear()
        }
    }

    @Test
    fun `a start whose live policy is absent, empty or different fails, and the actor never runs`() {
        for (live in others) {
            ate.livePolicy = live

            val failed = assertThrows(SubstrateFailed::class.java, { cluster.create(spec("7"), "s-1", started) }, live)

            assertEquals(false, failed.retry, live)
            assertTrue(ate.calls.none { it.startsWith("resume") || it.startsWith("in ") }, live)
            assertTrue(ate.actors.isEmpty(), live)
        }
    }

    @Test
    fun `the installer runs after the policy of the running actor is read back, and the start waits for it`() {
        cluster.create(spec("7"), "session-1", started)

        val before = ate.calls.takeWhile { it != install }
        assertTrue(before.containsAll(confined), before.toString())
        assertEquals(confined.last(), before.last())
        assertEquals(install, ate.calls.last())
    }

    @Test
    fun `no installer runs when the policy is gone after the resume, and an actor the start did not make stays`() {
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"
        ate.policyAfterResume = ""

        val failed = assertThrows(SubstrateFailed::class.java) { cluster.create(spec("7"), "session-1", started) }

        val message = failed.message.orEmpty()
        assertTrue("stop the agent sandbox and start a new one" in message, message)
        assertTrue(ate.calls.none { it == install }, ate.calls.toString())
        assertTrue("sandbox-7" in ate.actors)
    }

    @Test
    fun `the installer runs as the install step, which has its own time limit`() {
        val steps = mutableListOf<String>()
        val channel = object : ActorChannel {
            override fun run(actor: String, command: String) = installed.also { steps += "command" }

            override fun install(actor: String, command: String) = installed.also { steps += "install" }
        }
        val settings = AgentRuntimeSettings.Substrate(atespace = "trial-space")

        SubstrateSandboxCluster(ate, settings, records, channel).create(spec("7"), "session-1", started)

        assertEquals(listOf("install"), steps)
    }

    @Test
    fun `the installer command takes no input from the caller of the start`() {
        val hostile = SandboxSpec("7", "a; id", "\$(id)", "`id`", "| id", SandboxSize("standard", 4, 4), "&& id")

        cluster.create(hostile, "; id", started)

        assertEquals(listOf(install), ate.calls.filter { it.startsWith("in ") })
    }

    @Test
    fun `a start whose install gets no answer says if to send it again, for its own actor and for a kept one`() {
        for ((kept, again) in listOf(false to true, true to true, false to false)) {
            ate.actors.clear()
            if (kept) ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"
            val channel = ActorChannel { _, _ -> throw SubstrateFailed("No answer.", again, mayHaveRun = true) }
            val settings = AgentRuntimeSettings.Substrate(atespace = "trial-space")
            val lost = SubstrateSandboxCluster(ate, settings, records, channel)

            val failed = assertThrows(SubstrateFailed::class.java) { lost.create(spec("7"), "s-1", started) }

            val message = failed.message.orEmpty()
            assertTrue("No answer." in message && "sandbox-7" !in message, message)
            assertEquals(again, "Send the start again." in message, message)
            assertTrue(failed.retry == again && !failed.mayHaveRun, message)
            assertEquals(kept, "sandbox-7" in ate.actors)
        }
    }

    @Test
    fun `a repeated start on the actor of a failed install runs the installer again`() {
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"
        installed = CommandResult("", "the download failed\n", 1)
        assertThrows(SubstrateFailed::class.java) { cluster.create(spec("7"), "s-1", started) }
        installed = CommandResult("", "", 0)

        cluster.create(spec("7"), "s-1", started)

        assertEquals(2, ate.calls.count { it == install })
        assertEquals(install, ate.calls.last())
    }

    @Test
    fun `a lost install names none of the router answer in the text that logs carry`() {
        val lostAnswer = ActorChannel { _, _ ->
            throw SubstrateFailed("made-up-value", retry = true, withoutOutput = "No answer.")
        }
        val leaking = SubstrateSandboxCluster(
            ate,
            AgentRuntimeSettings.Substrate(atespace = "trial-space", template = "shell-template", vcpu = 2, memoryGiB = 1),
            records,
            lostAnswer,
        )

        val failed = assertThrows(SubstrateFailed::class.java) { leaking.create(spec("7"), "s-1", started) }

        assertTrue("No answer. Send the start again." in failed.withoutOutput, failed.withoutOutput)
        assertFalse("made-up-value" in failed.withoutOutput, failed.withoutOutput)
    }

    @Test
    fun `an installer that ends with an error names none of its printed text in the text that logs carry`() {
        installed = CommandResult("", "made-up-value\n", 1)

        val failed = assertThrows(SubstrateFailed::class.java) { cluster.create(spec("7"), "s-1", started) }

        assertTrue("The installer ended with exit code 1" in failed.withoutOutput, failed.withoutOutput)
        assertTrue("egress list of agent-runtime" in failed.withoutOutput, failed.withoutOutput)
        assertFalse("made-up-value" in failed.withoutOutput, failed.withoutOutput)
    }

    @Test
    fun `an installer that crashes names no download cause in the text that logs carry`() {
        installed = CommandResult("", "Traceback (most recent call last):\nKeyError: 'pin'\n", 1)

        val failed = assertThrows(SubstrateFailed::class.java) { cluster.create(spec("7"), "s-1", started) }

        assertTrue("The installer ended with exit code 1" in failed.withoutOutput, failed.withoutOutput)
        assertTrue("check the installer in the image of the actor template" in failed.withoutOutput, failed.withoutOutput)
        assertFalse("egress list" in failed.withoutOutput, failed.withoutOutput)
        assertFalse("KeyError" in failed.withoutOutput, failed.withoutOutput)
    }

    @Test
    fun `an installer that refuses the download for good names the pinned release in the text that logs carry`() {
        installed = CommandResult("", "made-up-value\n", 3)

        val failed = assertThrows(SubstrateFailed::class.java) { cluster.create(spec("7"), "s-1", started) }

        assertTrue("The installer ended with exit code 3" in failed.withoutOutput, failed.withoutOutput)
        assertTrue("claude-release.json" in failed.withoutOutput, failed.withoutOutput)
        assertTrue(
            "has no release for the version and platform in claude-release.json" in failed.withoutOutput,
            failed.withoutOutput,
        )
        assertFalse(failed.retry, failed.message)
        assertFalse("made-up-value" in failed.withoutOutput, failed.withoutOutput)
    }

    @Test
    fun `a failed install that also fails to delete its actor names none of the installer text in the text that logs carry`() {
        installed = CommandResult("", "made-up-value\n", 1)
        ate.broken += "delete"

        val failed = assertThrows(SubstrateFailed::class.java) { cluster.create(spec("7"), "s-1", started) }

        assertTrue("Substrate did not confirm" in failed.withoutOutput, failed.withoutOutput)
        assertFalse("made-up-value" in failed.withoutOutput, failed.withoutOutput)
    }

    private data class Ending(val exit: Int, val printed: String, val again: Boolean, val wanted: String)

    @Test
    fun `each way the installer can end names no actor, says what to do and if a new start can help`() {
        val image = "Check that the image of the actor template shell-template holds"
        val signal = "Try again. If a signal ends it again, check that an agent sandbox of the actor template " +
            "shell-template has enough free memory."
        val pinned = "The download is not the pinned one. Do not start this agent sandbox; ask the owner."
        val later = "The download host answered 503. Nothing is installed. Start a new agent sandbox later."
        val endings = listOf(
            Ending(1, later, true, later),
            Ending(3, pinned, false, pinned),
            Ending(3, "", false, "gave no reason. Ask the owner of agent-runtime."),
            Ending(2, "python3: cannot open the file", false, image),
            Ending(126, "", false, image),
            Ending(127, "", false, image),
            Ending(137, "", true, "(exit code 137). $signal"),
            Ending(-9, "", true, "(exit code -9). $signal"),
            Ending(1, "Traceback (most recent call last):\nKeyError: 'pin'", true, "KeyError: 'pin'. Try again."),
            Ending(5, "", true, "exit code 5. It said: nothing."),
            Ending(1, "lost\n[relay: the output is cut at 1 bytes. Write it to a file.]", true, "start fails. lost"),
        )
        for ((exit, printed, again, wanted) in endings) {
            installed = CommandResult("", printed, exit)

            val failed = assertThrows(SubstrateFailed::class.java) { cluster.create(spec("7"), "s-1", started) }

            val message = failed.message.orEmpty()
            assertTrue(wanted in message && "sandbox-7" !in message && "[relay" !in message, message)
            assertEquals(again, failed.retry, message)
            assertTrue(ate.actors.isEmpty(), message)
            assertNull(cluster.find("7"))
            ate.policies.clear()
        }
    }

    @Test
    fun `a suspended agent sandbox whose policy changed does not resume`() {
        cluster.create(spec("7"), "session-1", started)
        cluster.suspend("7")
        ate.livePolicy = policyOf(rule(hosts + "example.com"))

        assertThrows(SubstrateFailed::class.java) { cluster.resume("7") }

        assertEquals("ACTOR_STATE_SUSPENDED", ate.actors["sandbox-7"])
    }

    @Test
    fun `a command reaches no actor whose policy is absent, empty or different`() {
        val asked = mutableListOf<String>()
        val talking = SubstrateSandboxCluster(
            ate,
            AgentRuntimeSettings.Substrate(atespace = "trial-space"),
            records,
            ActorChannel { actor, _ ->
                asked += actor
                CommandResult("", "", 0)
            },
        )
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"
        for (live in others) {
            ate.livePolicy = live

            assertThrows(SubstrateFailed::class.java, { talking.run("7", "uname -a") }, live)
        }
        assertEquals(emptyList<String>(), asked)
    }

    private fun attaching(asked: MutableList<String>) = SubstrateSandboxCluster(
        ate,
        AgentRuntimeSettings.Substrate(atespace = "trial-space"),
        records,
        object : ActorChannel {
            override fun run(actor: String, command: String) = CommandResult("", "", 0)

            override fun terminal(actor: String, name: String, key: String, rows: Int, cols: Int, person: Boolean): SandboxTerminal {
                asked += actor
                throw SandboxActionUnavailable()
            }
        },
    )

    @Test
    fun `no terminal opens in an actor whose policy is absent, empty or different`() {
        val asked = mutableListOf<String>()
        val talking = attaching(asked)
        ate.actors["sandbox-7"] = "ACTOR_STATE_RUNNING"

        for (live in others) {
            ate.livePolicy = live

            assertThrows(SubstrateFailed::class.java, { talking.terminal("7", "main", "k", 24, 80) }, live)
        }
        assertEquals(emptyList<String>(), asked)
    }

    @Test
    fun `the person of the owner right opens no terminal in a marked sandbox with an absent, empty or other policy`() {
        val asked = mutableListOf<String>()
        val talking = attaching(asked)
        talking.create(spec("7").copy(signIn = true), "lane-writer", started)
        val service = serving(talking)

        for (live in others) {
            ate.livePolicy = live

            assertThrows(SubstrateFailed::class.java, { service.openPersonTerminal("7", "main", "k", 24, 80) }, live)
        }
        assertEquals(emptyList<String>(), asked)

        ate.livePolicy = null
        assertThrows(SandboxActionUnavailable::class.java) { service.openPersonTerminal("7", "main", "k", 24, 80) }
        assertEquals(listOf("sandbox-7"), asked)
    }

    private fun serving(cluster: SandboxCluster) = SandboxService(
        cluster,
        AgentRuntimeSettings(
            sizes = AgentRuntimeSettings.Sizes(
                AgentRuntimeSettings.Dimensions(2, 4),
                AgentRuntimeSettings.Dimensions(4, 8),
            ),
            warmPool = 0,
            quotas = mapOf("factory" to 1),
            quotasDefault = 0,
            expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
            links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
            kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
            pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
        ),
        Clock.fixed(started, ZoneOffset.UTC),
        object : SandboxIds {
            override fun next() = "7"
        },
    )

    @Test
    fun `a terminal goes to an actor that has the listed policy`() {
        val asked = mutableListOf<String>()
        val talking = attaching(asked)
        talking.create(spec("7"), "session-1", started)

        assertThrows(SandboxActionUnavailable::class.java) { talking.terminal("7", "main", "k", 24, 80) }

        assertEquals(listOf("sandbox-7"), asked)
    }

    @Test
    fun `a policy answer that is not JSON names the command that reads the policy`() {
        cluster.create(spec("7"), "session-1", started)
        ate.livePolicy = "not json"
        val failed = assertThrows(SubstrateFailed::class.java) { cluster.run("7", "uname -a") }
        assertTrue("kubectl-ate get egress-policy sandbox-7 -a trial-space" in failed.message.orEmpty(), failed.message)
    }

    @Test
    fun `a failed start names the missing policy and a step that works after the actor is deleted`() {
        ate.livePolicy = ""

        val failed = assertThrows(SubstrateFailed::class.java) { cluster.create(spec("7"), "session-1", started) }

        val message = failed.message.orEmpty()
        assertTrue("sandbox-7 has no egress policy" in message, message)
        assertTrue("what else writes egress policies in the atespace trial-space" in message, message)
        assertTrue("send the start again" in message, message)
        assertFalse("kubectl-ate get" in message, message)
        assertFalse("stop the agent sandbox" in message, message)
    }

    @Test
    fun `a start that fails on an actor it did not make keeps the command that reads its policy`() {
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"
        ate.livePolicy = ""

        val failed = assertThrows(SubstrateFailed::class.java) { cluster.create(spec("7"), "session-1", started) }

        val message = failed.message.orEmpty()
        assertTrue("kubectl-ate get egress-policy sandbox-7 -a trial-space" in message, message)
        assertTrue("stop the agent sandbox and start a new one" in message, message)
        assertEquals("ACTOR_STATE_SUSPENDED", ate.actors["sandbox-7"])
    }

    @Test
    fun `a refused resume or command says how to read the policy and to replace the agent sandbox`() {
        cluster.create(spec("7"), "session-1", started)
        ate.livePolicy = ""

        for (refused in listOf<() -> Unit>({ cluster.resume("7") }, { cluster.run("7", "uname -a") })) {
            val message = assertThrows(SubstrateFailed::class.java) { refused() }.message.orEmpty()

            assertTrue("kubectl-ate get egress-policy sandbox-7 -a trial-space" in message, message)
            assertTrue("stop the agent sandbox and start a new one" in message, message)
        }
    }

    @Test
    fun `a start creates an actor, sets its policy, resumes it, then installs Claude Code`() {
        val record = cluster.create(spec("7"), "session-1", started)

        assertEquals(
            listOf("create actor sandbox-7 -a trial-space --template shell-template") + confined +
                "resume actor sandbox-7 -a trial-space" + confined.last() + install,
            ate.calls.drop(1),
        )
        assertEquals(SandboxState.HELD, record.state)
        assertEquals("session-1", record.holder)
        assertEquals(record, cluster.find("7"))
        assertEquals("ACTOR_STATE_RUNNING", ate.actors["sandbox-7"])
    }

    @Test
    fun `the service makes only these Substrate calls, each on an actor of its atespace`() {
        val talking = SubstrateSandboxCluster(ate, settings, records, ActorChannel { _, _ -> CommandResult("", "", 0) })

        talking.create(spec("7"), "session-1", started)
        talking.find("7")
        talking.list("factory")
        talking.suspend("7")
        talking.resume("7")
        talking.run("7", "uname -a")
        talking.runEnded("7")
        talking.delete("7")

        assertEquals(
            setOf(
                "create actor",
                "get actor",
                "resume actor",
                "suspend actor",
                "delete actor",
                "create egress-policy",
                "get egress-policy",
            ),
            ate.calls.map { call -> call.split(" ").take(2).joinToString(" ") }.toSet(),
        )
    }

    @Test
    fun `the size of a record is the size of the actor, not the size asked for`() {
        assertEquals(SandboxSize("standard", 2, 1), cluster.create(spec("7"), "session-1", started).spec.size)
    }

    @Test
    fun `a standard start reports the limits of the actor template`() {
        val template = Files.createTempFile("actor-template-", ".json").apply {
            Files.writeString(
                this,
                """{"metadata":{"atespace":"trial-space","name":"shell-template"},"resources":{"limits":{"cpuMillicores":2000,"memoryBytes":2147483648}}}""",
            )
        }
        val read = AgentRuntimeSettings.Substrate(templateFile = template.toString()).withTemplateFile()
        val templated = SubstrateSandboxCluster(ate, read, records, ActorChannel { _, _ -> installed })

        assertEquals(SandboxSize("standard", 2, 2), templated.create(spec("7"), "session-1", started).spec.size)
    }

    @Test
    fun `an agent sandbox with no holder is warm`() {
        assertEquals(SandboxState.WARM, cluster.create(spec("7"), null, started).state)
    }

    @Test
    fun `an actor that does not resume is deleted, and the failure says what Substrate answered`() {
        ate.broken += "resume"

        val failed = assertThrows(SubstrateFailed::class.java) { cluster.create(spec("7"), "session-1", started) }

        assertTrue("code = Unavailable desc = no answer" in failed.message.orEmpty())
        assertTrue("kubectl-ate get actor sandbox-7 -a trial-space" in failed.message.orEmpty())
        assertTrue(ate.actors.isEmpty())
        assertNull(cluster.find("7"))
    }

    @Test
    fun `a create that fails after it made the actor leaves no actor behind`() {
        ate.lostAnswers += "create"

        assertThrows(SubstrateFailed::class.java) { cluster.create(spec("7"), "session-1", started) }

        assertTrue(ate.actors.isEmpty())
        assertNull(cluster.find("7"))
    }

    @Test
    fun `an actor that cannot be deleted after a failed start stays on record, so it counts and can be stopped`() {
        ate.broken += listOf("resume", "delete")

        val failed = assertThrows(SubstrateFailed::class.java) { cluster.create(spec("7"), "session-1", started) }

        assertTrue("did not confirm that the actor sandbox-7 is deleted" in failed.message.orEmpty(), failed.message)
        assertEquals(false, failed.retry)
        assertEquals("7", failed.leftBehind)
        assertEquals(listOf("7"), cluster.list("factory").map { it.spec.id })
        ate.broken.clear()
        cluster.delete("7")
        assertTrue(ate.actors.isEmpty())
    }

    @Test
    fun `a start that repeats after a restart takes the actor that is already there`() {
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"

        val record = cluster.create(spec("7"), "session-1", started)

        assertEquals(SandboxState.HELD, record.state)
        assertEquals("ACTOR_STATE_RUNNING", ate.actors["sandbox-7"])
    }

    @Test
    fun `a failed start keeps an actor that it did not make, on record so it counts and can be stopped`() {
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"
        ate.broken += listOf("create", "resume")

        val keyed = spec("7").copy(requestKey = "key-1")
        assertThrows(SubstrateFailed::class.java) { cluster.create(keyed, "session-1", started) }

        assertNull(cluster.list("factory").single().spec.requestKey, "a repeat of the start must not count as done")

        assertEquals("ACTOR_STATE_SUSPENDED", ate.actors["sandbox-7"])
        assertEquals(listOf("7"), cluster.list("factory").map { it.spec.id })
    }

    @Test
    fun `a start that cannot see whether the actor is there makes and deletes none, and keeps a record`() {
        ate.actors["sandbox-7"] = "ACTOR_STATE_RUNNING"
        ate.broken += "get"

        assertThrows(SubstrateFailed::class.java) { cluster.create(spec("7"), "session-1", started) }

        assertEquals(1, ate.calls.size)
        ate.broken.clear()
        assertEquals("7", cluster.find("7")?.spec?.id)
    }

    @Test
    fun `a list holds the agent sandboxes of the suborg whose actor is still there`() {
        cluster.create(spec("1"), "session-1", started)
        cluster.create(spec("2", suborg = "other"), "session-2", started)
        cluster.create(spec("3"), "session-3", started)
        ate.actors.remove("sandbox-3")

        assertEquals(listOf("1"), cluster.list("factory").map { it.spec.id })
    }

    @Test
    fun `with no actor at all, a list is empty`() {
        assertEquals(emptyList<String>(), cluster.list("factory").map { it.spec.id })
    }

    @Test
    fun `an actor that Substrate cannot report is not taken as absent`() {
        cluster.create(spec("7"), "session-1", started)
        ate.broken += "get"

        assertThrows(SubstrateFailed::class.java) { cluster.find("7") }
        assertThrows(SubstrateFailed::class.java) { cluster.list("factory") }
    }

    @Test
    fun `an answer that cannot be read names the agent sandbox and the next step`() {
        cluster.create(spec("7"), "session-1", started)
        ate.garbled = true

        val one = assertThrows(SubstrateFailed::class.java) { cluster.find("7") }.message.orEmpty()
        val all = assertThrows(SubstrateFailed::class.java) { cluster.list("factory") }.message.orEmpty()

        assertTrue("kubectl-ate get actor sandbox-7 -a trial-space" in one, one)
        assertTrue("kubectl-ate get actor -a trial-space" in all, all)
    }

    @Test
    fun `a failure that a retry cannot fix says so`() {
        cluster.create(spec("7"), "session-1", started)
        ate.broken += "get"
        assertTrue(assertThrows(SubstrateFailed::class.java) { cluster.find("7") }.retry)

        ate.broken.clear()
        ate.refused = true

        assertEquals(false, assertThrows(SubstrateFailed::class.java) { cluster.find("7") }.retry)
    }

    @Test
    fun `a new state and holder are kept, and an unknown id is refused`() {
        cluster.create(spec("7"), "session-1", started)

        cluster.setState("7", SandboxState.ARCHIVING, "session-1")

        assertEquals(SandboxState.ARCHIVING, cluster.find("7")?.state)
        assertThrows(SandboxNotFound::class.java) { cluster.setState("8", SandboxState.HELD, null) }
    }

    @Test
    fun `a stop deletes the actor, and a second stop succeeds`() {
        cluster.create(spec("7"), "session-1", started)

        cluster.delete("7")
        cluster.delete("7")

        assertTrue(ate.actors.isEmpty())
        assertNull(cluster.find("7"))
    }

    @Test
    fun `a stop that Substrate does not do keeps the agent sandbox`() {
        cluster.create(spec("7"), "session-1", started)
        ate.broken += "delete"

        assertThrows(SubstrateFailed::class.java) { cluster.delete("7") }

        assertEquals("7", cluster.find("7")?.spec?.id)
    }

    @Test
    fun `a crashed actor is an ended run`() {
        cluster.create(spec("7"), "session-1", started)
        assertEquals(false, cluster.runEnded("7"))

        ate.actors["sandbox-7"] = "ACTOR_STATE_CRASHED"

        assertEquals(true, cluster.runEnded("7"))
    }

    @Test
    fun `services and a shape of its own are refused before any actor is made`() {
        val services = assertThrows(AdmissionRefused::class.java) {
            cluster.create(spec("7", services = listOf("postgresql")), "session-1", started)
        }
        val shape = assertThrows(AdmissionRefused::class.java) {
            cluster.create(spec("8", size = "shape"), "session-1", started)
        }

        val preset = assertThrows(AdmissionRefused::class.java) {
            cluster.create(spec("9", size = "writer-4gi"), "session-1", started)
        }

        assertEquals("SHAPE_NOT_AVAILABLE", preset.code)
        assertEquals("SERVICES_NOT_AVAILABLE", services.code)
        assertEquals("SHAPE_NOT_AVAILABLE", shape.code)
        assertTrue(ate.calls.isEmpty())
    }

    @Test
    fun `one marked actor that cannot be asked for does not hide the other lost ones`() {
        listOf("7", "8").forEach { cluster.create(spec(it).copy(signIn = true), "session-1", started) }
        ate.actors.clear()
        ate.unanswered += "sandbox-7"

        assertEquals(listOf("8"), cluster.lost("factory").map { it.spec.id })
    }

    @Test
    fun `a marked actor that cannot be asked for is logged with no answer of kubectl-ate`(output: CapturedOutput) {
        cluster.create(spec("7").copy(signIn = true), "session-1", started)
        ate.actors.clear()
        ate.unanswered += "sandbox-7"

        cluster.lost("factory")

        assertTrue("Substrate did not report the actor" in output.out, output.out)
        assertFalse("code = Unavailable" in output.out, output.out)
    }

    @Test
    fun `a call that Substrate refuses for a marked agent sandbox names no answer of kubectl-ate`() {
        cluster.create(spec("7").copy(signIn = true), "session-1", started)
        ate.unanswered += "sandbox-7"

        val failed = assertThrows(SubstrateFailed::class.java) { cluster.find("7") }

        assertFalse("code = Unavailable" in failed.message.orEmpty(), failed.message)
        assertFalse("code = Unavailable" in failed.withoutOutput, failed.withoutOutput)
    }

    @Test
    fun `a refused call for a marked agent sandbox names the gRPC code and none of the rest of the error`() {
        cluster.create(spec("7").copy(signIn = true), "session-1", started)
        val failing = SubstrateSandboxCluster(
            AteCommand { AteResult(1, "", "Error: made-up-text rpc error: code = Unavailable desc = made-up-detail\n") },
            settings,
            records,
        )

        val failed = assertThrows(SubstrateFailed::class.java) { failing.find("7") }

        val message = failed.message.orEmpty()
        assertTrue("gRPC code is Unavailable" in message, message)
        assertFalse("made-up" in message, message)
    }

    @Test
    fun `a call that Substrate refuses for an unmarked agent sandbox names the cause in its error`() {
        cluster.create(spec("7"), "session-1", started)
        ate.unanswered += "sandbox-7"

        val failed = assertThrows(SubstrateFailed::class.java) { cluster.find("7") }

        assertTrue("code = Unavailable" in failed.message.orEmpty(), failed.message)
    }

    @Test
    fun `the installer output of a marked agent sandbox is in no error and no log line`(output: CapturedOutput) {
        installed = CommandResult("made-up-marker\n", "made-up-marker rpc error: code = NoSuchCode\n", 1)

        val failed = assertThrows(SubstrateFailed::class.java) {
            cluster.create(spec("7").copy(signIn = true), "session-1", started)
        }

        for (text in listOf(failed.message.orEmpty(), failed.withoutOutput, output.out)) {
            assertFalse("made-up-marker" in text || "NoSuchCode" in text, text)
        }
        assertTrue("installer-failed" in failed.message.orEmpty(), failed.message)
    }

    @Test
    fun `a refused call for a marked agent sandbox with a false code word names the code as unknown`() {
        cluster.create(spec("7").copy(signIn = true), "session-1", started)
        val failing = SubstrateSandboxCluster(
            AteCommand { AteResult(1, "made-up-marker", "Error: made-up-marker rpc error: code = NoSuchCode desc = made-up-marker\n") },
            settings,
            records,
        )

        val failed = assertThrows(SubstrateFailed::class.java) { failing.find("7") }

        for (text in listOf(failed.message.orEmpty(), failed.withoutOutput)) {
            assertTrue("substrate-call-failed" in text && "gRPC code is unknown" in text, text)
            assertFalse("made-up-marker" in text || "NoSuchCode" in text, text)
        }
    }

    @Test
    fun `a marked actor that cannot be asked for is logged with its name and no output`(output: CapturedOutput) {
        cluster.create(spec("7").copy(signIn = true), "session-1", started)
        val failing = SubstrateSandboxCluster(
            AteCommand { arguments ->
                if (arguments.getOrNull(2) == "-a") AteResult(0, "{\"actors\":[]}", "")
                else AteResult(1, "made-up-marker", "Error: made-up-marker rpc error: code = NoSuchCode desc = made-up-marker\n")
            },
            settings,
            records,
        )

        failing.lost("factory")

        assertTrue("substrate-call-failed" in output.out && "gRPC code is unknown" in output.out, output.out)
        assertFalse("made-up-marker" in output.out || "NoSuchCode" in output.out, output.out)
    }

    @Test
    fun `the answer of the API to a refused call for a marked agent sandbox holds no made-up output and no code word`() {
        cluster.create(spec("7").copy(signIn = true), "session-1", started)
        val failing = SubstrateSandboxCluster(
            AteCommand { AteResult(1, "made-up-marker", "Error: made-up-marker rpc error: code = NoSuchCode desc = made-up-marker\n") },
            settings,
            records,
        )
        val failed = assertThrows(SubstrateFailed::class.java) { failing.find("7") }

        val answer = dev.kore.agentruntime.api.ApiErrors().actionFailed(failed).body?.message.orEmpty()

        assertTrue("did not do the call" in answer, answer)
        assertFalse("made-up-marker" in answer || "NoSuchCode" in answer, answer)
    }

    @Test
    fun `a marked installer that fails without a traceback names the download cause and no output`() {
        installed = CommandResult("planted-secret-stdout", "planted-secret-stderr\n", 1)

        val failed = assertThrows(SubstrateFailed::class.java) {
            cluster.create(spec("7").copy(signIn = true), "session-1", started)
        }

        val message = failed.message.orEmpty()
        assertTrue("The download host may answer later" in message, message)
        assertTrue("installer-failed" in message, message)
        assertFalse("planted-secret" in message, message)
        assertFalse("planted-secret" in failed.withoutOutput, failed.withoutOutput)
    }

    @Test
    fun `a marked installer that refuses for good names the pinned release and no output`() {
        installed = CommandResult("planted-secret-stdout", "planted-secret-stderr\n", 3)

        val failed = assertThrows(SubstrateFailed::class.java) {
            cluster.create(spec("7").copy(signIn = true), "session-1", started)
        }

        val message = failed.message.orEmpty()
        assertTrue("claude-release.json" in message, message)
        assertTrue("installer-refused" in message, message)
        assertFalse("planted-secret" in message, message)
        assertFalse("planted-secret" in failed.withoutOutput, failed.withoutOutput)
    }

    @Test
    fun `a marked installer that crashes after a traceback keeps the retry and names no download cause`() {
        installed = CommandResult(
            "planted-secret-stdout",
            "Traceback (most recent call last):\nplanted-secret-stderr\n",
            1,
        )

        val failed = assertThrows(SubstrateFailed::class.java) {
            cluster.create(spec("7").copy(signIn = true), "session-1", started)
        }

        val message = failed.message.orEmpty()
        assertTrue("Try again" in message, message)
        assertFalse("download host" in message, message)
        assertFalse("planted-secret" in message, message)
        assertFalse("planted-secret" in failed.withoutOutput, failed.withoutOutput)
    }

    @Test
    fun `a marked call that kubectl-ate gives no answer to names the timeout and its setting, and no output`() {
        cluster.create(spec("7").copy(signIn = true), "session-1", started)
        ate.timedOut += "sandbox-7"

        val failed = assertThrows(SubstrateFailed::class.java) { cluster.find("7") }

        val message = failed.message.orEmpty()
        assertTrue("kubectl-ate gave no answer in 120 seconds" in message, message)
        assertTrue(
            "Try again. If it happens again, check that the Substrate API answers, or set " +
                "agent-runtime.substrate.timeout-seconds to a longer time." in message,
            message,
        )
        assertFalse("code = " in message, message)
        assertFalse("planted-secret" in message, message)
        assertFalse("planted-secret" in failed.withoutOutput, failed.withoutOutput)
    }

    @Test
    fun `a marked installer that cannot run names the image check and no retry`() {
        installed = CommandResult("", "made-up-installer-output\n", 2)

        val failed = assertThrows(SubstrateFailed::class.java) {
            cluster.create(spec("7").copy(signIn = true), "session-1", started)
        }

        val message = failed.message.orEmpty()
        assertTrue("holds /usr/local/lib/kore/install_claude.py and python3" in message, message)
        assertTrue("installer-cannot-run" in message, message)
        assertFalse("Try again" in message, message)
        assertFalse(failed.retry, message)
    }

    @Test
    fun `a marked installer that refuses for good asks the owner and says no try again`() {
        installed = CommandResult("", "made-up-installer-output\n", 3)

        val failed = assertThrows(SubstrateFailed::class.java) {
            cluster.create(spec("7").copy(signIn = true), "session-1", started)
        }

        val message = failed.message.orEmpty()
        assertTrue("ask the owner of agent-runtime" in message, message)
        assertTrue("installer-refused" in message, message)
        assertFalse("Try again" in message, message)
        assertFalse(failed.retry, message)
    }

    @Test
    fun `an unreadable record of a marked agent sandbox names no answer and logs the record problem`(output: CapturedOutput) {
        val dir = Files.createTempDirectory(shared, "unreadable")
        Files.writeString(dir.resolve("7.json"), "not a record")
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"
        ate.broken += "delete"
        val unreadable = SubstrateSandboxCluster(ate, settings, SandboxRecordFiles(dir))

        val failed = assertThrows(SubstrateFailed::class.java) { unreadable.delete("7") }

        assertFalse("code = Unavailable" in failed.message.orEmpty(), failed.message)
        assertTrue("is not a record of an agent sandbox" in output.out, output.out)
        assertTrue("record-unreadable" in output.out, output.out)
    }

    @Test
    fun `suspend and resume are calls on the actor, and a refusal says what Substrate answered`() {
        cluster.create(spec("7"), "session-1", started)
        ate.calls.clear()

        cluster.suspend("7")
        cluster.resume("7")

        assertEquals(
            listOf("suspend actor sandbox-7 -a trial-space") + confined + "resume actor sandbox-7 -a trial-space",
            ate.calls,
        )
        ate.broken += "suspend"
        assertTrue("code = Unavailable" in assertThrows(SubstrateFailed::class.java) { cluster.suspend("7") }.message.orEmpty())
    }

    @Test
    fun `a command goes to the actor of the agent sandbox`() {
        val asked = mutableListOf<Pair<String, String>>()
        val talking = SubstrateSandboxCluster(
            ate,
            AgentRuntimeSettings.Substrate(atespace = "trial-space"),
            records,
            ActorChannel { actor, command ->
                asked += actor to command
                CommandResult("hello", "", 0)
            },
        )
        talking.create(spec("7"), "session-1", started)
        asked.clear()

        assertEquals(CommandResult("hello", "", 0), talking.run("7", "echo hello"))
        assertEquals(listOf("sandbox-7" to "echo hello"), asked)
    }

    @Test
    fun `a command with no route to the actor says so and keeps the agent sandbox`() {
        cluster.create(spec("7"), "session-1", started)
        val routeless = SubstrateSandboxCluster(ate, AgentRuntimeSettings.Substrate(atespace = "trial-space"), records)

        val refused = assertThrows(SandboxActionUnavailable::class.java) { routeless.run("7", "uname -a") }

        assertEquals(
            "blocked: no command route to an agent sandbox is set, so no command runs; ask the owner of agent-runtime",
            refused.message,
        )
        assertEquals("session-1", cluster.find("7")?.holder)
        assertTrue(ate.calls.none { it.startsWith("delete") })
        assertThrows(SandboxActionUnavailable::class.java) { routeless.create(spec("8"), "session-1", started) }
        assertTrue("sandbox-8" !in ate.actors)
    }

    @Test
    fun `the work relay of the cluster starts the work in the actor of a bare sandbox id`() {
        val installedAnswer = """{"stdout": "", "stderr": "", "exitCode": 0}"""
        val workingAnswer = """{"state": "working"}"""
        val router = StrictRouter({ ate.actors.keys }) { request ->
            val body = if (request.startsWith("POST /commands")) installedAnswer else workingAnswer
            ByteArrayInputStream("HTTP/1.1 200 OK\r\ncontent-length: ${body.length}\r\n\r\n$body".toByteArray())
        }
        val wired = SubstrateSandboxCluster(ate, settings, records, RouterChannel({ router.open() }, "router.invalid", settings))
        wired.create(spec("7"), "session-1", started)

        val relay = checkNotNull(wired.workRelay())

        assertEquals(RelayState.Working, relay.start("7", "fix the test", byteArrayOf(1)))
        assertTrue("\r\nate-target-actor: trial-space/sandbox-7\r\n" in router.sent, router.sent)
    }

    @Test
    fun `the work relay sends nothing to an agent sandbox whose policy is absent, empty or different`() {
        val router = StrictRouter({ ate.actors.keys }) { request ->
            val body = if (request.startsWith("POST /commands")) {
                """{"stdout": "", "stderr": "", "exitCode": 0}"""
            } else {
                """{"state": "working"}"""
            }
            ByteArrayInputStream("HTTP/1.1 200 OK\r\ncontent-length: ${body.length}\r\n\r\n$body".toByteArray())
        }
        val wired = SubstrateSandboxCluster(ate, settings, records, RouterChannel({ router.open() }, "router.invalid", settings))
        wired.create(spec("7"), "session-1", started)
        val relay = checkNotNull(wired.workRelay())
        val opened = router.opened

        ate.livePolicy = ""
        val missing = assertThrows(SubstrateFailed::class.java) { relay.start("7", "fix the test", byteArrayOf(1)) }
        assertTrue("sandbox-7 has no egress policy" in missing.message.orEmpty(), missing.message)
        for (live in others) {
            ate.livePolicy = live

            assertThrows(SubstrateFailed::class.java, { relay.start("7", "fix the test", byteArrayOf(1)) }, live)
            assertThrows(SubstrateFailed::class.java, { relay.read("7") }, live)
        }
        assertEquals(opened, router.opened)
    }

    private fun answering(answer: (String) -> CommandResult): SubstrateSandboxCluster =
        SubstrateSandboxCluster(ate, settings, records, ActorChannel { actor, command ->
            ate.calls += "in $actor: $command"
            answer(command)
        })

    @Test
    fun `the three start files reach the sandbox while its record is still unfinished`() {
        val unfinished = mutableListOf<Boolean?>()
        val wired = answering { command ->
            if (command.startsWith("mkdir -p ~/start")) unfinished += records.get("7")?.unfinished
            installed
        }

        wired.create(spec("7"), "session-1", started, SandboxFiles("Ticket title", "Do the brief.", "Half done."))

        assertEquals(listOf(true, true, true), unfinished)
        assertEquals(false, records.get("7")?.unfinished)
    }

    @Test
    fun `a file that is not written deletes the actor this start made, leaves no record, and says it is ended`() {
        val wired = answering { command -> if (command.contains("brief.md")) CommandResult("", "", 1) else installed }

        val refused = assertThrows(SandboxFilesNotWritten::class.java) {
            wired.create(spec("7"), "session-1", started, SandboxFiles("Ticket title", "Do the brief.", "Half done."))
        }

        assertTrue("the agent sandbox is ended" in refused.message.orEmpty(), refused.message)
        assertEquals("7", refused.id)
        assertTrue(ate.actors.isEmpty())
        assertNull(records.get("7"))
    }

    @Test
    fun `a file that is not written on an actor this start did not make keeps the actor on record and says it is kept`() {
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"
        val wired = answering { command -> if (command.contains("brief.md")) CommandResult("", "", 1) else installed }

        val refused = assertThrows(SandboxFilesNotWritten::class.java) {
            wired.create(spec("7"), "session-1", started, SandboxFiles("Ticket title", "Do the brief.", "Half done."))
        }

        assertTrue("the agent sandbox is kept" in refused.message.orEmpty(), refused.message)
        assertTrue("DELETE /api/v1/agent-sandboxes/7," in refused.message.orEmpty(), refused.message)
        assertFalse("{id}" in refused.message.orEmpty(), refused.message)
        assertEquals("7", refused.id)
        assertTrue(ate.actors.containsKey("sandbox-7"))
        assertTrue(records.get("7") != null)
    }

    companion object {
        @TempDir
        @JvmStatic
        lateinit var shared: Path
    }
}
