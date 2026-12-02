# Jenkins controller image: LTS core plus a fixed plugin set.
#
# Plugins and configuration are baked in, not clicked in the UI, so the controller can be
# rebuilt from source. The config lives outside JENKINS_HOME on purpose: the PVC mounts over
# /var/jenkins_home and would otherwise hide the file.
FROM jenkins/jenkins:lts-jdk21

ENV JAVA_OPTS="-Djenkins.install.runSetupWizard=false -XX:MaxRAMPercentage=60"
ENV CASC_JENKINS_CONFIG=/opt/jenkins/casc.yaml

COPY plugins.txt /usr/share/jenkins/ref/plugins.txt
RUN jenkins-plugin-cli --plugin-file /usr/share/jenkins/ref/plugins.txt --verbose

COPY casc/jenkins.yaml /opt/jenkins/casc.yaml
