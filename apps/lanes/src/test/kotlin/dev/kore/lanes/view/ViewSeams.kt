package dev.kore.lanes.view

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.IssueView
import dev.kore.lanes.github.OpenLeaf
import dev.kore.lanes.github.PullRequestView
import dev.kore.lanes.line.FakeRequestSource
import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import dev.kore.lanes.weights.InMemoryWeightStore
import dev.kore.lanes.weights.ProductWeight
import dev.kore.lanes.weights.WeightEntry
import dev.kore.lanes.weights.WeightStore
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.context.SecurityContextImpl
import org.springframework.security.web.context.HttpSessionSecurityContextRepository
import java.time.Instant

class FakeProductCatalog : ProductCatalog {
    private var held: List<String> = listOf("alpha")

    fun hold(vararg products: String) {
        held = products.toList()
    }

    override fun products(): List<String> = held
}

@TestConfiguration(proxyBeanMethods = false)
class ViewFlagOnSeam {
    @Bean
    @Primary
    fun fakeProductCatalog(): FakeProductCatalog = FakeProductCatalog()

    @Bean
    @Primary
    fun viewFlagOn(): FlagSource = { flagName -> flagName == "lanes-view" }

    @Bean
    @Primary
    fun fakeRequestSource(): FakeRequestSource = FakeRequestSource(Instant::now)

    @Bean
    @Primary
    fun fakeProductWeights(): FakeProductWeights = FakeProductWeights()
}

class FakeProductWeights : ProductWeights {
    private var held: WeightsRead = WeightsRead.Done(emptyList())

    fun hold(vararg weights: ProductWeight) {
        held = WeightsRead.Done(weights.toList())
    }

    override fun read(): WeightsRead = held
}

class CountingRequestSource : RequestSource {
    var reads: Int = 0

    override fun read(): RequestRead {
        reads++
        return RequestRead.Done(emptyList(), Instant.now())
    }
}

class CountingProductWeights : ProductWeights {
    var reads: Int = 0

    override fun read(): WeightsRead {
        reads++
        return WeightsRead.Done(emptyList())
    }
}

@TestConfiguration(proxyBeanMethods = false)
class CountingSourceSeam {
    @Bean
    @Primary
    fun countingRequestSource(): CountingRequestSource = CountingRequestSource()

    @Bean
    @Primary
    fun countingProductWeights(): CountingProductWeights = CountingProductWeights()
}

class CountingWeightStore : WeightStore {
    private val inner = InMemoryWeightStore()
    var reads: Int = 0

    override fun append(entry: WeightEntry) = inner.append(entry)

    override fun entries(): List<WeightEntry> {
        reads++
        return inner.entries()
    }

    override fun currentWeights(): Map<String, Long> {
        reads++
        return inner.currentWeights()
    }
}

class CountingGitHubPort : GitHubPort {
    private val inner = FakeGitHubPort()
    var calls: Int = 0

    override fun issue(number: Int): GitHubResult<IssueView> {
        calls++
        return inner.issue(number)
    }

    override fun parent(number: Int): GitHubResult<Int?> {
        calls++
        return inner.parent(number)
    }

    override fun setAssignee(number: Int, login: String): GitHubResult<Unit> {
        calls++
        return inner.setAssignee(number, login)
    }

    override fun clearAssignee(number: Int): GitHubResult<Unit> {
        calls++
        return inner.clearAssignee(number)
    }

    override fun comment(number: Int, text: String): GitHubResult<Unit> {
        calls++
        return inner.comment(number, text)
    }

    override fun closePullRequest(number: Int): GitHubResult<Unit> {
        calls++
        return inner.closePullRequest(number)
    }

    override fun openPullRequests(): GitHubResult<List<PullRequestView>> {
        calls++
        return inner.openPullRequests()
    }

    override fun openLeaves(productSlug: String): GitHubResult<List<OpenLeaf>> {
        calls++
        return inner.openLeaves(productSlug)
    }
}

@TestConfiguration(proxyBeanMethods = false)
class ViewFlagOnWeightsOffSeam {
    @Bean
    @Primary
    fun fakeProductCatalog(): FakeProductCatalog = FakeProductCatalog()

    @Bean
    @Primary
    fun lanesViewOnAndLanesWeightsOff(): FlagSource = { flagName -> flagName == "lanes-view" }

    @Bean
    @Primary
    fun fakeRequestSource(): FakeRequestSource = FakeRequestSource(Instant::now)

    @Bean
    @Primary
    fun countingWeightStore(): CountingWeightStore = CountingWeightStore()

    @Bean
    @Primary
    fun countingGitHubPort(): CountingGitHubPort = CountingGitHubPort()
}

fun signedInSession(): MockHttpSession =
    MockHttpSession().apply {
        setAttribute(
            HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
            SecurityContextImpl(
                UsernamePasswordAuthenticationToken(
                    "fake-user",
                    null,
                    listOf(SimpleGrantedAuthority("ROLE_USER")),
                ),
            ),
        )
    }
