"""v2: vouched attestations from an attested domain's page, stored quotes, no truncation."""

import json

import pytest

from tests.direct.conftest import ORG, QUOTE, README, TEAM, github, request_repo, tag, team, to_hex, vouch


def test_vouched_issued_with_quote(att, direct_vm, direct_alice, direct_bob):
    r = vouch(direct_vm, att, direct_alice, direct_bob)
    assert r["status"] == "ACTIVE"
    a = att.get_attestation(1)
    assert a["kind"] == "vouched" and a["issuer_domain"] == ORG and a["issuer"].lower() == to_hex(direct_alice).lower()
    assert a["quote"] == "Grace Hopper, Head of Security"
    assert att.is_vouched(to_hex(direct_bob), "ACME.example") is True
    assert att.is_attested(to_hex(direct_bob), "vouched") is True
    assert att.is_vouched(to_hex(direct_bob), "other.example") is False
    assert att.is_vouched(to_hex(direct_alice), ORG) is False


def test_vouched_needs_a_live_domain_attestation(att, direct_vm, direct_alice, direct_bob):
    team(direct_vm, direct_alice, direct_bob)
    direct_vm.sender = direct_bob
    with direct_vm.expect_revert("not on a domain with an active domain attestation"):
        att.request("vouched", TEAM, "is Head of Security at Acme", 30)
    # A rejected domain request does not make it an issuer either.
    team(direct_vm, direct_alice, direct_bob, domain_body="nothing")
    direct_vm.sender = direct_alice
    assert att.request("domain", ORG, "x" * 10, 90)["status"] == "REJECTED"
    direct_vm.sender = direct_bob
    with direct_vm.expect_revert("not on a domain with an active domain attestation"):
        att.request("vouched", TEAM, "is Head of Security at Acme", 30)


def test_subdomain_page_counts_parent_lookalike_does_not(att, direct_vm, direct_alice, direct_bob):
    vouch(direct_vm, att, direct_alice, direct_bob)
    direct_vm.mock_web(r"people\.acme\.example", {"status": 200, "body": f"<p>Grace Hopper, Head of Security {tag(direct_bob)}</p>"})
    direct_vm.sender = direct_bob
    assert att.request("vouched", "https://people.acme.example/grace", "is Head of Security at Acme", 30)["status"] == "ACTIVE"
    assert att.get_attestation(2)["issuer_domain"] == ORG
    with direct_vm.expect_revert("not on a domain"):
        att.request("vouched", "https://notacme.example/team", "is Head of Security at Acme", 30)


def test_issuer_cannot_vouch_for_itself(att, direct_vm, direct_alice):
    team(direct_vm, direct_alice, direct_alice)
    direct_vm.sender = direct_alice
    att.request("domain", ORG, "x" * 10, 90)
    with direct_vm.expect_revert("your own domain: use kind web"):
        att.request("vouched", TEAM, "is Head of Security at Acme", 30)


def test_page_must_name_the_member_by_tag(att, direct_vm, direct_alice, direct_bob, direct_charlie):
    # The page lists Bob's tag; Charlie claims the same entry.
    team(direct_vm, direct_alice, direct_bob)
    direct_vm.sender = direct_alice
    att.request("domain", ORG, "x" * 10, 90)
    direct_vm.sender = direct_charlie
    r = att.request("vouched", TEAM, "is Head of Security at Acme", 30)
    assert r["status"] == "REJECTED" and r["reason"].startswith("ownership_tag_missing")


def test_unsupported_role_rejected(att, direct_vm, direct_alice, direct_bob):
    r = vouch(direct_vm, att, direct_alice, direct_bob, statement="is the CEO of Acme", supported=False)
    assert r["status"] == "REJECTED" and r["reason"].startswith("not_supported")
    assert att.get_attestation(1)["quote"] == ""


def test_vouch_lapses_with_the_issuers_domain(att, direct_vm, direct_alice, direct_bob):
    vouch(direct_vm, att, direct_alice, direct_bob)
    direct_vm.sender = direct_alice
    att.revoke(0)
    assert att.get_attestation(1)["status"] == "LAPSED"
    assert att.is_vouched(to_hex(direct_bob), ORG) is False
    assert att.is_attested(to_hex(direct_bob), "vouched") is False
    with direct_vm.expect_revert("not active"):
        att.recheck(1)
    # The domain is attested again by the same issuer: the vouch is live again.
    team(direct_vm, direct_alice, direct_bob)
    att.request("domain", ORG, "x" * 10, 90)
    assert att.get_attestation(1)["status"] == "ACTIVE"
    assert att.is_vouched(to_hex(direct_bob), ORG) is True


def test_vouch_does_not_survive_a_new_domain_holder(att, direct_vm, direct_alice, direct_bob, direct_charlie):
    vouch(direct_vm, att, direct_alice, direct_bob)
    # The domain changes hands: Charlie now serves the tag and attests it.
    team(direct_vm, direct_charlie, direct_bob)
    direct_vm.sender = direct_charlie
    assert att.request("domain", ORG, "x" * 10, 90)["status"] == "ACTIVE"
    assert att.get_attestation(1)["status"] == "LAPSED"
    assert att.is_vouched(to_hex(direct_bob), ORG) is False


def test_recheck_revokes_when_the_page_drops_the_member(att, direct_vm, direct_alice, direct_bob):
    vouch(direct_vm, att, direct_alice, direct_bob)
    team(direct_vm, direct_alice, direct_bob, page="<html><h1>Team</h1><p>Alan Turing, Engineer</p></html>")
    r = att.recheck(1)
    assert r["status"] == "REVOKED" and r["reason"].startswith("ownership_tag_missing")


def test_recheck_new_quote_after_change(att, direct_vm, direct_alice, direct_bob):
    vouch(direct_vm, att, direct_alice, direct_bob)
    page = f"<html><p>Grace Hopper, VP Security and Head of Security ({tag(direct_bob)})</p></html>"
    team(direct_vm, direct_alice, direct_bob, page=page, quote="Grace Hopper, VP Security and Head of Security")
    assert att.recheck(1)["code"] == "supported"
    assert att.get_attestation(1)["quote"] == "Grace Hopper, VP Security and Head of Security"


def test_stored_quote_for_repo(att, direct_vm, direct_alice):
    request_repo(direct_vm, att, direct_alice)
    assert att.get_attestation(0)["quote"] == QUOTE


def test_quote_not_in_source_reverts(att, direct_vm, direct_alice):
    github(direct_vm, direct_alice)
    direct_vm._llm_mocks.clear()
    direct_vm.mock_llm(r"verify a public claim", json.dumps({"supported": True, "quote": "Used by every Fortune 500 company.", "reason": "x"}))
    direct_vm.sender = direct_alice
    with direct_vm.expect_revert("[LLM_ERROR] the quote is not in the source"):
        att.request("github_repo", "acme/widget", "maintains acme/widget for Acme", 30)


def test_long_source_rejected_never_cut(att, direct_vm, direct_alice):
    r = request_repo(direct_vm, att, direct_alice, readme=README + " filler" * 3500)
    assert r["status"] == "REJECTED" and r["reason"].startswith("source_too_long")


def test_validator_checks_the_quote(att, direct_vm, direct_alice, direct_bob):
    vouch(direct_vm, att, direct_alice, direct_bob)
    stored = direct_vm._captured_validators[-1][0]
    assert stored["quote"] == "Grace Hopper, Head of Security" and "page" not in stored
    team(direct_vm, direct_alice, direct_bob)
    assert direct_vm.run_validator() is True
    # Same verdict, a quote this validator does not find in its copy, or a missing quote.
    assert direct_vm.run_validator(leader_result={**stored, "quote": "Grace Hopper, CEO"}) is False
    assert direct_vm.run_validator(leader_result={**stored, "quote": ""}) is False
    assert direct_vm.run_validator(leader_result={k: v for k, v in stored.items() if k != "quote"}) is False
    # Quote case, quote marks and spacing do not matter.
    assert direct_vm.run_validator(leader_result={**stored, "quote": "grace  hopper, HEAD of security"}) is True


@pytest.mark.parametrize("kind", ["vouched"])
def test_vouched_validation(att, direct_vm, direct_alice, kind):
    direct_vm.sender = direct_alice
    with direct_vm.expect_revert("https URL"):
        att.request(kind, "http://acme.example/team", "is Head of Security at Acme", 30)
