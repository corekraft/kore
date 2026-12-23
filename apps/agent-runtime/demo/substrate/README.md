# The Substrate trial

`deploy.sh` puts the demo of agent-runtime on a trial cluster that runs Agent Substrate. Do not use it on kore-nonprod or on prod.

## What the trial cluster must have

- Agent Substrate, with the atespace `ate-demo-sandbox` and workers that have the label `workload: sandbox`.
- A registry that the cluster reads as `localhost:5001`. Set `REGISTRY` if its name is different.

The host must have `kubectl`, `kubectl-ate`, `docker` and `mise` on `PATH`.

## Deploy

```sh
KUBECONFIG=<kubeconfig of the trial cluster> bash apps/agent-runtime/demo/substrate/deploy.sh
```

The script allows only agent-runtime through `atenet-router`, because the actor image opens a shell. A new install of Substrate removes that setting, so run the script again after it. The script then makes the actor template, the image of the service, the access policy and the Deployment. It is safe to run again. A restart of the service loses its records, and the actors stay.

## Use

Forward a port to the service:

```sh
kubectl --kubeconfig <kubeconfig of the trial cluster> -n agent-runtime port-forward deployment/agent-runtime --address 127.0.0.1 8080
```

Start an agent sandbox. Use the `id` of the answer in the calls that follow.

```sh
curl -X POST http://127.0.0.1:8080/api/v1/agent-sandboxes -H 'Content-Type: application/json' -H 'Idempotency-Key: demo-1' \
  -d '{"suborg":"factory","lane":"agent-runtime","product":"agent-runtime","idea":"demo","holder":"demo","live":false}'
```

Run a command, suspend and resume. The answer of suspend and of resume gives the `runState`.

```sh
curl -X POST http://127.0.0.1:8080/api/v1/agent-sandboxes/<id>/commands -H 'Content-Type: application/json' -d '{"command":"uname -a"}'
curl -X POST http://127.0.0.1:8080/api/v1/agent-sandboxes/<id>/suspend
curl -X POST http://127.0.0.1:8080/api/v1/agent-sandboxes/<id>/resume
```

The demo has no archive, so it refuses a stop. Delete the actor yourself:

```sh
kubectl-ate --kubeconfig <kubeconfig of the trial cluster> delete actor sandbox-<id> -a ate-demo-sandbox
```
