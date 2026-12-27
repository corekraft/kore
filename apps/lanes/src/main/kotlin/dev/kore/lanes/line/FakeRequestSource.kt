package dev.kore.lanes.line

class FakeRequestSource : RequestSource {
    private var held: List<SourceRequest> = emptyList()

    fun hold(requests: List<SourceRequest>) {
        held = requests.toList()
    }

    override fun read(): RequestRead = RequestRead.Done(held)
}
