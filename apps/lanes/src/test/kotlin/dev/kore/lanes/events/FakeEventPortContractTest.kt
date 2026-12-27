package dev.kore.lanes.events

class FakeEventPortContractTest : EventPortContract() {
    override fun newPort(): EventPort = FakeEventPort()
}
