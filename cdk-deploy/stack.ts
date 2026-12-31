import { App, Stack, RemovalPolicy, Duration, CfnOutput } from "aws-cdk-lib";
import { Bucket, BlockPublicAccess } from "aws-cdk-lib/aws-s3";
import {
  BucketDeployment,
  CacheControl,
  Source,
} from "aws-cdk-lib/aws-s3-deployment";
import {
  Certificate,
  CertificateValidation,
} from "aws-cdk-lib/aws-certificatemanager";
import { ARecord, HostedZone, RecordTarget } from "aws-cdk-lib/aws-route53";
import { CloudFrontTarget } from "aws-cdk-lib/aws-route53-targets";
import {
  AllowedMethods,
  CachePolicy,
  Distribution,
  Function as EdgeFunction,
  FunctionCode,
  FunctionEventType,
  HttpVersion,
  OriginProtocolPolicy,
  OriginRequestPolicy,
  ResponseHeadersPolicy,
  ViewerProtocolPolicy,
} from "aws-cdk-lib/aws-cloudfront";
import { HttpOrigin, S3BucketOrigin } from "aws-cdk-lib/aws-cloudfront-origins";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const app = new App();
const stage = process.env.STAGE;
const branch = process.env.BRANCH_SLUG;
if (!stage || !["dev", "staging", "production"].includes(stage))
  throw Error("Invalid STAGE");
if (
  stage === "dev"
    ? !branch || !/^[a-z0-9-]{1,28}-[a-f0-9]{12}$/.test(branch)
    : branch !== "main"
)
  throw Error("Invalid BRANCH_SLUG for stage");
const production = stage === "production";
const prefix = production ? "" : (stage === "dev" ? branch : "staging") + ".";
const domain = prefix + "dayleaf.ruchij.com";
const apiHost = prefix + "habit-tracker.home.ruchij.com";
const stack = new Stack(
  app,
  "DayleafFrontend-" + (stage === "dev" ? branch : stage),
  {
    env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: "us-east-1" },
    terminationProtection: production,
  },
);
const zone = HostedZone.fromLookup(stack, "Zone", { domainName: "ruchij.com" });
const certificate = new Certificate(stack, "Certificate", {
  domainName: domain,
  validation: CertificateValidation.fromDns(zone),
});
const bucket = new Bucket(stack, "Site", {
  bucketName: domain,
  blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
  enforceSSL: true,
  removalPolicy: production ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
  autoDeleteObjects: !production,
});

// Rewrite only SPA paths at the S3 behavior. A distribution-wide 403/404
// fallback would turn API errors into successful HTML responses.
const router = new EdgeFunction(stack, "Routes", {
  code: FunctionCode.fromInline(`
function handler(event) {
  var request = event.request;
  if (['/', '/sign-in', '/sign-up', '/demo'].indexOf(request.uri) !== -1) {
    request.uri = '/index.html';
  }
  return request;
}`),
});
const distribution = new Distribution(stack, "Distribution", {
  domainNames: [domain],
  certificate,
  httpVersion: HttpVersion.HTTP2_AND_3,
  defaultBehavior: {
    origin: S3BucketOrigin.withOriginAccessControl(bucket),
    viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
    responseHeadersPolicy: ResponseHeadersPolicy.SECURITY_HEADERS,
    functionAssociations: [
      { eventType: FunctionEventType.VIEWER_REQUEST, function: router },
    ],
  },
  additionalBehaviors: {
    "/api/*": {
      origin: new HttpOrigin(apiHost, {
        protocolPolicy: OriginProtocolPolicy.HTTPS_ONLY,
      }),
      viewerProtocolPolicy: ViewerProtocolPolicy.HTTPS_ONLY,
      allowedMethods: AllowedMethods.ALLOW_ALL,
      cachePolicy: CachePolicy.CACHING_DISABLED,
      originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
    },
  },
});
const client = "../build/client";
const assets = new BucketDeployment(stack, "Assets", {
  destinationBucket: bucket,
  sources: [Source.asset(client, { exclude: ["index.html"] })],
  cacheControl: [
    CacheControl.maxAge(Duration.days(365)),
    CacheControl.immutable(),
  ],
  prune: false,
  memoryLimit: 1024,
});
// Keep the SPA's inline-script allowlist tied to the matching HTML revision.
const html = readFileSync(client + "/index.html", "utf8");
const hashes = Array.from(
  html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g),
  (m) => "'sha256-" + createHash("sha256").update(m[1]!).digest("base64") + "'",
);
const policy =
  "default-src 'self'; script-src 'self' " +
  hashes.join(" ") +
  "; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'";
const index = new BucketDeployment(stack, "Index", {
  destinationBucket: bucket,
  sources: [
    Source.data(
      "index.html",
      html.replace(
        "<head>",
        `<head><meta http-equiv="Content-Security-Policy" content="${policy}">`,
      ),
    ),
  ],
  contentType: "text/html; charset=utf-8",
  cacheControl: [CacheControl.noCache()],
  prune: false,
  distribution,
  distributionPaths: ["/*"],
  memoryLimit: 1024,
});
index.node.addDependency(assets);
new ARecord(stack, "Alias", {
  zone,
  recordName: domain,
  target: RecordTarget.fromAlias(new CloudFrontTarget(distribution)),
});
new CfnOutput(stack, "SiteUrl", { value: "https://" + domain });
