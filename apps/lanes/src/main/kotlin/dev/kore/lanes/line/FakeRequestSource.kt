package dev.kore.lanes.line

import java.time.Instant

class FakeRequestSource(private val now: () -> Instant) : RequestSource {
    private var held: List<SourceRequest> = emptyList()

    fun hold(requests: List<SourceRequest>) {
        held = requests.toList()
    }

    override fun read(): RequestRead = RequestRead.Done(held, now())
}
