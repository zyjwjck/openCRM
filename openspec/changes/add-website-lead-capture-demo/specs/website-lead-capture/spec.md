# Spec Delta

## Purpose

Allows an external website visitor to submit contact information through a demo lead-capture form, which results in a CRM lead being created through the AI agent where possible, attributed to a virtual Agent user and marked as a website-form lead.

## ADDED Requirements

### Requirement: Lead capture form accepts visitor information

The demo page SHALL present a lead-capture form modeled on a website inquiry popup, collecting at least: name, phone, email, company, and inquiry message. The system SHALL validate required fields and obvious format errors before submission.

#### Scenario: Visitor submits a valid inquiry
- **GIVEN** the demo lead-capture page is open
- **WHEN** the visitor fills in all required fields with valid values and submits
- **THEN** the form is accepted and a submission request is sent to the backend

#### Scenario: Visitor submits missing or malformed fields
- **GIVEN** the demo lead-capture page is open
- **WHEN** the visitor submits with a required field empty or an invalid email/phone
- **THEN** the submission is rejected client-side with a field-level error and no backend request is made

### Requirement: Lead is created through AI with backend fallback

On a valid submission, the system SHALL first attempt to create the lead through the nanobot MCP `lead_create` capability. If that attempt fails or is unavailable, the system SHALL create the lead directly via the backend using the same normalized data.

#### Scenario: MCP lead creation succeeds
- **GIVEN** the nanobot MCP service is reachable and `lead_create` is available
- **WHEN** a valid inquiry is submitted
- **THEN** a lead is created in CRM with the submitted information and the response indicates the lead was created by AI

#### Scenario: MCP lead creation fails
- **GIVEN** the nanobot MCP service is unreachable or returns an error for `lead_create`
- **WHEN** a valid inquiry is submitted
- **THEN** the system creates the lead directly in the backend, the response indicates fallback was used, and no duplicate lead is created

#### Scenario: Both MCP and backend creation fail
- **GIVEN** both the MCP capability and the backend lead creation fail
- **WHEN** a valid inquiry is submitted
- **THEN** the submission returns an error to the client, no partial lead is persisted, and the error is suitable for logging

### Requirement: Created lead is attributed to the virtual Agent user

Every lead created by this capability SHALL have its creator set to a dedicated virtual Agent user belonging to the same organization as the submission context. The virtual Agent user SHALL be distinct from any real CRM user.

#### Scenario: Virtual Agent user does not yet exist
- **GIVEN** no virtual Agent user exists for the target organization
- **WHEN** the first inquiry for that organization is processed
- **THEN** a virtual Agent user and its organization Profile are created idempotently, and the new lead is attributed to that user

#### Scenario: Virtual Agent user already exists
- **GIVEN** a virtual Agent user already exists for the target organization
- **WHEN** another inquiry is processed
- **THEN** the existing virtual Agent user is reused without creating duplicates, and the new lead is attributed to it

### Requirement: Created lead is marked with the website-form source

Every lead created by this capability SHALL carry a source value that identifies it as originating from a website form, and SHALL be distinguishable from manually created leads.

#### Scenario: Lead appears with website-form source
- **GIVEN** an inquiry has been successfully submitted
- **WHEN** the resulting lead is viewed or queried in CRM
- **THEN** its source is the website-form source option rather than an unrelated source such as email or campaign

### Requirement: Submission endpoint is protected and tenant-scoped

The lead-capture submission endpoint SHALL reject unauthorized requests and SHALL create the lead in the organization determined by the authenticated integration context, never from client-supplied organization data.

#### Scenario: Unauthorized submission is rejected
- **GIVEN** a request to the submission endpoint without valid integration credentials
- **WHEN** the request is processed
- **THEN** the endpoint rejects it and no lead is created

#### Scenario: Organization cannot be forged by the client
- **GIVEN** a submission with a client-supplied organization identifier that differs from the authenticated context
- **WHEN** the request is processed
- **THEN** the client-supplied value is ignored and the lead is created in the authenticated organization
