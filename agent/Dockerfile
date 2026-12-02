# CI build agent. One image, used as one container in every build pod.
#
# Deliberately boring: bun for the app, git for the checkout, kubectl for the deploy stage,
# curl + jq for the smoke test. No Docker client, no daemon socket - the image build happens
# in a sibling container (BuildKit rootless), not through this one.
FROM oven/bun:1.4.4-slim

USER root
RUN apt-get update \
 && apt-get install -y --no-install-recommends git curl jq ca-certificates gettext-base \
 && rm -rf /var/lib/apt/lists/*

# kubectl: version pinned so a cluster upgrade is a deliberate change.
ARG KUBECTL_VERSION=v1.37.0
RUN curl -fsSLo /usr/local/bin/kubectl \
      "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/$(dpkg --print-architecture)/kubectl" \
 && chmod 0755 /usr/local/bin/kubectl

# Match the uid the Kubernetes pod template pins (runAsUser: 1000) and the uid the
# Jenkins kubernetes plugin uses for its jnlp container, so the shared workspace is writable.
USER 1000
ENV HOME=/home/bun
WORKDIR /home/jenkins/agent
