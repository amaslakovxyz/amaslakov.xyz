"""The Lambda entrypoint translates Function URL events through CloudFront."""

import base64
from typing import Any, cast

from mangum.types import LambdaContext

from blog.shell.lambda_handler import handler


def _event(path: str, host: str) -> dict[str, Any]:
    # Lambda Function URL payload (format 2.0), as forwarded by CloudFront.
    return {
        "version": "2.0",
        "routeKey": "$default",
        "rawPath": path,
        "rawQueryString": "",
        "headers": {
            "host": "abc.lambda-url.eu-central-1.on.aws",
            "x-forwarded-host": host,
            "x-forwarded-proto": "https",
        },
        "requestContext": {
            "accountId": "anonymous",
            "apiId": "abc",
            "domainName": "abc.lambda-url.eu-central-1.on.aws",
            "domainPrefix": "abc",
            "http": {
                "method": "GET",
                "path": path,
                "protocol": "HTTP/1.1",
                "sourceIp": "203.0.113.1",
                "userAgent": "pytest",
            },
            "requestId": "id",
            "routeKey": "$default",
            "stage": "$default",
            "time": "01/Jan/2026:00:00:00 +0000",
            "timeEpoch": 0,
        },
        "isBase64Encoded": False,
    }


class _Context:
    function_name = "amaslakov-xyz"
    aws_request_id = "id"


def test_blog_page_through_lambda() -> None:
    r = handler(_event("/", "amaslakov.xyz"), cast(LambdaContext, _Context()))
    assert r["statusCode"] == 200
    assert "amaslakov.xyz" in r["body"]


def test_world_image_is_base64_through_lambda() -> None:
    event = _event("/content/img/jazzoded-node.webp", "world.amaslakov.xyz")
    r = handler(event, cast(LambdaContext, _Context()))
    assert r["statusCode"] == 200
    assert r["isBase64Encoded"] is True
    assert base64.b64decode(r["body"])[:4] == b"RIFF"
