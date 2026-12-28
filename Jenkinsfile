@Library('apim-jenkins-lib@master') _

pipeline {
    agent { label 'default' }
    environment {
        ARTIFACTORY_CREDS = credentials('ARTIFACTORY_USERNAME_TOKEN')
        ARTIFACTORY_ARTIFACT_PATH = 'usw1.packages.broadcom.com/artifactory'
        ARTIFACTORY_ARTIFACT_NPM_DEV_PATH = "${env.ARTIFACTORY_ARTIFACT_PATH}/api/npm/apim-npm-dev-local/"
        ARTIFACTORY_ARTIFACT_NPM_RELEASE_PATH = "${env.ARTIFACTORY_ARTIFACT_PATH}/api/npm/apim-npm-release-local/"
        ARTIFACTORY_UPLOAD_PATH = "${env.ARTIFACTORY_ARTIFACT_PATH}/apim-npm-dev-local/graphman-cli/"
        ARTIFACTORY_EMAIL = 'bld-apim.teamcity@broadcom.com'
    }
    parameters {
        string(name: 'VAR_jdk_version', defaultValue: 'jdk11.0.18_10', description: 'JDK Version')
        booleanParam(
            defaultValue: false,
            description: 'true to publish the build artifacts to the artifactory.',
            name: 'PUBLISH_TO_ARTIFACTORY'
        )
        booleanParam(
            defaultValue: false,
            description: 'When true, triggers the Jest test pipeline (JenkinsTestfile).',
            name: 'RUN_JEST_TESTS'
        )
        string(
            name: 'CUSTOM_BUILD_NUMBER',
            defaultValue: '',
            description: 'Optional override for the build number used in the package version. Leave blank to use the Jenkins BUILD_NUMBER.'
        )
        string(name: 'VAR_default_gateway_address', defaultValue: 'https://localhost:8443/graphman', description: 'Default gateway address for Jest tests.')
        string(name: 'VAR_default_gateway_username', defaultValue: 'admin', description: 'Default gateway username for Jest tests.')
        password(name: 'VAR_default_gateway_password', defaultValue: '', description: 'Default gateway password for Jest tests.')
        string(name: 'VAR_source_gateway_address', defaultValue: 'https://localhost:8443/graphman', description: 'Source gateway address for Jest tests.')
        string(name: 'VAR_source_gateway_username', defaultValue: 'admin', description: 'Source gateway username for Jest tests.')
        password(name: 'VAR_source_gateway_password', defaultValue: '', description: 'Source gateway password for Jest tests.')
        string(name: 'VAR_target_gateway_address', defaultValue: 'https://localhost:8443/graphman', description: 'Target gateway address for Jest tests.')
        string(name: 'VAR_target_gateway_username', defaultValue: 'admin', description: 'Target gateway username for Jest tests.')
        password(name: 'VAR_target_gateway_password', defaultValue: '', description: 'Target gateway password for Jest tests.')
    }
    stages {
        stage('Update Java') {
             steps {
                 script {
                     sh 'java -version'
                     sh 'cd /usr/java; rm -rf default; ln -s ${VAR_jdk_version} default'
                     sh 'cd /usr/java; rm -rf latest; ln -s ${VAR_jdk_version} latest'
                     jdk_path="/usr/java/${VAR_jdk_version}"
                     sh 'java -version'
                  }
              }
         }
        stage("Build") {
            steps {
                echo "Building graphman-client ..."
                script {
                    def customBuildNumber = params.CUSTOM_BUILD_NUMBER?.trim()
                    def effectiveBuildNumber = customBuildNumber ? customBuildNumber : env.BUILD_NUMBER
                    if (!(effectiveBuildNumber ==~ /^[0-9]+$/)) {
                        error("CUSTOM_BUILD_NUMBER must be numeric, got: ${effectiveBuildNumber}")
                    }
                    withEnv(["EFFECTIVE_BUILD_NUMBER=${effectiveBuildNumber}"]) {
                        sh './build.sh $EFFECTIVE_BUILD_NUMBER $BRANCH_NAME'
                    }
                    sh "mkdir -p BuildArtifact"
                    sh "du -h"
                    sh "cp ./build/dist/layer7-graphman-* BuildArtifact"
                }
            }
        }
        stage('Publish to Artifactory') {
            when { expression { params.PUBLISH_TO_ARTIFACTORY }}
            steps {
                sh '''
                   echo prepare per-project npmrc file
                   export ARTIFACTORY_ARTIFACT_NPM_PATH=$ARTIFACTORY_ARTIFACT_NPM_DEV_PATH
                   if [[ $BRANCH_NAME == release/v* ]]; then export ARTIFACTORY_ARTIFACT_NPM_PATH=$ARTIFACTORY_ARTIFACT_NPM_RELEASE_PATH; fi
                   artifactoryCredentials=$(echo -n $ARTIFACTORY_CREDS_USR:$ARTIFACTORY_CREDS_PSW|base64 --wrap=0)
                   echo registry=https://$ARTIFACTORY_ARTIFACT_NPM_PATH > ./.npmrc
                   echo //$ARTIFACTORY_ARTIFACT_NPM_PATH:_auth=$artifactoryCredentials >> ./.npmrc
                   echo email=$ARTIFACTORY_EMAIL >> ./.npmrc
                   echo always-auth=true >> ./.npmrc
                   cat ./.npmrc

                   echo start publishing the artifacts
                   layer7Graphman=$(ls -d ./build/dist/layer7-graphman-*.tgz)
                   npm publish ${layer7Graphman} --registry https://${ARTIFACTORY_ARTIFACT_NPM_PATH}
                   rm -rf ./.npmrc
                   '''
                echo "published Graphman-client artifacts to artifactory"
           }
       }
        stage('Trigger Jest Tests') {
            when { expression { params.RUN_JEST_TESTS == true } }
            steps {
                script {
                    def branchName = URLEncoder.encode("${env.BRANCH_NAME}",java.nio.charset.StandardCharsets.UTF_8.toString())
                    build job: "gateway/tests/Graphman-Client/${branchName}",
                        propagate: false,
                        parameters: [
                            string(name: 'VAR_default_gateway_address', value: params.VAR_default_gateway_address),
                            string(name: 'VAR_default_gateway_username', value: params.VAR_default_gateway_username),
                            password(name: 'VAR_default_gateway_password', value: params.VAR_default_gateway_password),
                            string(name: 'VAR_source_gateway_address', value: params.VAR_source_gateway_address),
                            string(name: 'VAR_source_gateway_username', value: params.VAR_source_gateway_username),
                            password(name: 'VAR_source_gateway_password', value: params.VAR_source_gateway_password),
                            string(name: 'VAR_target_gateway_address', value: params.VAR_target_gateway_address),
                            string(name: 'VAR_target_gateway_username', value: params.VAR_target_gateway_username),
                            password(name: 'VAR_target_gateway_password', value: params.VAR_target_gateway_password)
                        ]
                }
            }
        }
    }

    post {
        always {
          script {
               archiveArtifacts artifacts: "BuildArtifact/**/*", allowEmptyArchive: true
          }
          echo "end"
       }
   }
}
