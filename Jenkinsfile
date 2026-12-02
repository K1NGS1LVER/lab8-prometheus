/*
 * Lab 8 - the Jenkins pipeline, unchanged from lab7 except for the namespace and the
 * Observe stage.
 *
 * The build environment is declared here, not in the Jenkins UI: one pod per build, two
 * containers, no Docker daemon anywhere. The `bun` container runs the application check
 * stages; the `buildkit` container turns the Dockerfile into an image and pushes it.
 *
 * Flow: checkout -> install -> verify (parallel) -> build+push -> deploy by digest ->
 * smoke test -> observe (ask Prometheus what it is scraping) -> archive. A failed smoke
 * test rolls the Deployment back automatically.
 */
pipeline {
  agent {
    kubernetes {
      defaultContainer 'bun'
      yaml '''
apiVersion: v1
kind: Pod
metadata:
  labels:
    app.kubernetes.io/name: lab8-agent
spec:
  serviceAccountName: jenkins-agent
  # One uid for every container in the pod. The shared workspace volume is group-writable,
  # so `bun` and `buildkit` can both read the checked-out source.
  securityContext:
    runAsUser: 1000
    runAsGroup: 1000
    fsGroup: 1000
    seccompProfile:
      type: Unconfined
  containers:
    - name: bun
      image: lab8/agent:1.0.0
      imagePullPolicy: IfNotPresent
      command: ["cat"]
      tty: true
      workingDir: /home/jenkins/agent
      resources:
        requests: {cpu: 200m, memory: 256Mi}
        limits: {cpu: "2", memory: 1Gi}
    - name: buildkit
      # Rootless BuildKit: no daemon socket, no privileged container. The process sandbox is
      # disabled, which is why the pod needs seccomp=Unconfined and nothing else.
      image: moby/buildkit:v0.25.0-rootless
      imagePullPolicy: IfNotPresent
      args:
        - --oci-worker-no-process-sandbox
        - --addr
        - tcp://127.0.0.1:1234
      workingDir: /home/jenkins/agent
      env:
        - name: BUILDKIT_HOST
          value: tcp://127.0.0.1:1234
      readinessProbe:
        exec:
          command: ["buildctl", "debug", "workers"]
        initialDelaySeconds: 3
        periodSeconds: 3
      resources:
        requests: {cpu: 200m, memory: 512Mi}
        limits: {cpu: "2", memory: 2Gi}
      securityContext:
        appArmorProfile:
          type: Unconfined
      volumeMounts:
        - name: buildkit-state
          mountPath: /home/user/.local/share/buildkit
  volumes:
    - name: buildkit-state
      emptyDir: {}
'''
    }
  }

  options {
    timestamps()
    ansiColor('xterm')
    timeout(time: 25, unit: 'MINUTES')
    disableConcurrentBuilds()
    buildDiscarder(logRotator(numToKeepStr: '10', artifactNumToKeepStr: '5'))
    // The checkout happens inside the pod, so the controller never clones the repo.
    skipDefaultCheckout()
  }

  environment {
    REGISTRY      = 'kind-registry:5000'
    IMAGE         = 'kind-registry:5000/buildbeacon'
    APP_NS        = 'lab8'
    MONITORING_NS = 'monitoring'
    DEPLOYMENT    = 'buildbeacon'
    SERVICE       = 'buildbeacon'
  }

  parameters {
    booleanParam(
      name: 'FORCE_SMOKE_FAILURE',
      defaultValue: false,
      description: 'Simulate a bad deploy: the smoke test expects a build number that cannot be running, so the rollback path executes.'
    )
  }

  stages {
    stage('Checkout') {
      steps {
        container('bun') {
          checkout scm
          sh '''#!/bin/sh
            set -eu
            git rev-parse HEAD > .build-sha
            echo "commit : $(cat .build-sha)"
            echo "subject: $(git log -1 --pretty=%s)"
            echo "branch : $(git rev-parse --abbrev-ref HEAD)"
          '''
        }
      }
    }

    stage('Install') {
      steps {
        container('bun') {
          sh '''#!/bin/sh
            set -eu
            bun install --frozen-lockfile
            bun --version
          '''
        }
      }
    }

    stage('Verify') {
      failFast true
      parallel {
        stage('Typecheck') {
          steps {
            container('bun') {
              sh 'bunx tsc --noEmit && echo "0 type errors"'
            }
          }
        }
        stage('Unit tests') {
          steps {
            container('bun') {
              sh '''#!/bin/sh
                set -eu
                mkdir -p reports
                bun test --reporter=junit --reporter-outfile=reports/junit.xml
              '''
            }
          }
          post {
            always {
              junit allowEmptyResults: true, testResults: 'reports/junit.xml'
            }
          }
        }
      }
    }

    stage('Build image') {
      steps {
        container('buildkit') {
          sh '''#!/bin/sh
            set -eu
            SHORT_SHA=$(cut -c1-7 .build-sha)
            IMAGE_TAG="${BUILD_NUMBER}-${SHORT_SHA}"
            echo "building ${IMAGE}:${IMAGE_TAG}"

            buildctl build \
              --frontend dockerfile.v0 \
              --local context=. \
              --local dockerfile=. \
              --opt filename=Dockerfile \
              --output "type=image,name=${IMAGE}:${IMAGE_TAG},push=true,registry.insecure=true" \
              --export-cache "type=registry,ref=${IMAGE}:buildcache,mode=max,registry.insecure=true" \
              --import-cache "type=registry,ref=${IMAGE}:buildcache,registry.insecure=true" \
              --metadata-file .build-meta.json

            DIGEST=$(sed -n 's/.*"containerimage.digest": *"\\(sha256:[0-9a-f]*\\)".*/\\1/p' .build-meta.json)
            test -n "$DIGEST"
            echo "${BUILD_NUMBER}" > .build-tag
            echo "${IMAGE}@${DIGEST}" > .build-ref
            echo "pushed ${IMAGE}:${IMAGE_TAG}"
            echo "digest ${DIGEST}"
          '''
        }
      }
    }

    stage('Deploy') {
      steps {
        container('bun') {
          sh '''#!/bin/sh
            set -eu
            export IMAGE="$(cat .build-ref)"
            export BUILD_SHA="$(cat .build-sha)"
            export BUILD_NUMBER="${BUILD_NUMBER}"
            export BUILT_BY="jenkins/lab8-pipeline#${BUILD_NUMBER}"
            export BUILD_URL="${BUILD_URL}"
            export BUILD_TIME="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
            export BUILD_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
            [ "$BUILD_BRANCH" = "HEAD" ] && export BUILD_BRANCH="main"

            echo "deploying ${IMAGE}"
            echo "to        ${APP_NS}/${DEPLOYMENT}"

            envsubst '${IMAGE} ${BUILD_SHA} ${BUILD_NUMBER} ${BUILT_BY} ${BUILD_URL} ${BUILD_TIME} ${BUILD_BRANCH}' \
              < k8s/app/deployment.yaml | kubectl apply -f -
            kubectl apply -f k8s/app/service.yaml

            kubectl -n "${APP_NS}" rollout status "deployment/${DEPLOYMENT}" --timeout=180s
            kubectl -n "${APP_NS}" get pods -l app.kubernetes.io/name="${DEPLOYMENT}" -o wide

            touch .deployed
          '''
        }
      }
    }

    stage('Smoke test') {
      steps {
        container('bun') {
          sh '''#!/bin/sh
            set -eu
            EXPECTED="$(cat .build-tag)"
            if [ "${FORCE_SMOKE_FAILURE:-false}" = "true" ]; then
              echo "simulating a bad deploy: expecting build #999999"
              EXPECTED=999999
            fi

            kubectl -n "${APP_NS}" port-forward --address 127.0.0.1 "svc/${SERVICE}" 18080:80 >/tmp/port-forward.log 2>&1 &
            PF_PID=$!
            trap 'kill $PF_PID 2>/dev/null || true' EXIT

            for i in $(seq 1 30); do
              if curl -fsS http://127.0.0.1:18080/healthz >/dev/null 2>&1; then break; fi
              sleep 1
            done

            ./scripts/smoke.sh http://127.0.0.1:18080 "$EXPECTED"
          '''
        }
      }
    }

    stage('Observe') {
      steps {
        container('bun') {
          sh '''#!/bin/sh
            set -eu
            kubectl -n "${MONITORING_NS}" port-forward --address 127.0.0.1 svc/prometheus 19090:9090 >/tmp/prom-port-forward.log 2>&1 &
            PF_PID=$!
            trap 'kill $PF_PID 2>/dev/null || true' EXIT

            for i in $(seq 1 30); do
              if curl -fsS http://127.0.0.1:19090/-/ready >/dev/null 2>&1; then break; fi
              sleep 1
            done

            ./scripts/check-monitoring.sh http://127.0.0.1:19090 "$(cat .build-tag)"
          '''
        }
      }
    }
  }

  post {
    always {
      archiveArtifacts artifacts: 'reports/**, .build-meta.json', allowEmptyArchive: true, fingerprint: true
    }
    failure {
      script {
        if (fileExists('.deployed')) {
          echo 'Smoke test or Observe failed: rolling the Deployment back'
          sh '''#!/bin/sh
            set -eu
            REV=$(kubectl -n "${APP_NS}" get "deployment/${DEPLOYMENT}" \
              -o jsonpath='{.metadata.annotations.deployment\\.kubernetes\\.io/revision}' 2>/dev/null || echo 0)
            if [ "${REV:-0}" -le 1 ]; then
              echo "revision ${REV:-1} is the first deploy: nothing to roll back"
              exit 0
            fi
            kubectl -n "${APP_NS}" rollout undo "deployment/${DEPLOYMENT}"
            kubectl -n "${APP_NS}" rollout status "deployment/${DEPLOYMENT}" --timeout=180s
            kubectl -n "${APP_NS}" rollout history "deployment/${DEPLOYMENT}"
          '''
        } else {
          echo 'Failed before deployment: nothing to roll back'
        }
      }
    }
  }
}
