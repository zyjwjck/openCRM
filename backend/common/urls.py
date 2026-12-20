from django.urls import path
from rest_framework_simplejwt import views as jwt_views

from common.views.agent_views import (
    McpTokenExchangeView,
    NanobotCredentialView,
    WebsiteLeadCaptureView,
)
from common.views.auth_views import (
    LoginView,
    MeView,
    OrgAwareTokenRefreshView,
    OrgSwitchView,
    RegisterView,
)
from common.views.analytics_views import ChartDataQueryView
from common.views.dashboard_views import ActivityListView, ApiHomeView
from common.views.document_views import DocumentDetailView, DocumentListView
from common.views.organization_views import (
    OrgProfileCreateView,
    OrgUpdateView,
    ProfileDetailView,
    ProfileView,
)
from common.views.settings_views import DomainDetailView, DomainList
from common.views.org_settings_views import OrgSettingsView
from common.views.options_views import OptionsView
from common.views.tags_views import TagsDetailView, TagsListView, TagsRestoreView
from common.views.team_views import TeamsDetailView, TeamsListView
from common.views.user_views import (
    GetTeamsAndUsersView,
    UserDetailView,
    UserPasswordView,
    UsersListView,
    UserStatusView,
)

app_name = "api_common"


urlpatterns = [
    path("dashboard/", ApiHomeView.as_view()),
    # 通用图表数据查询 (ChatBI)
    path("analytics/chart-data/", ChartDataQueryView.as_view(), name="chart_data_query"),
    # JWT Authentication endpoints for SvelteKit integration
    path("auth/login/", LoginView.as_view(), name="login"),
    path("auth/register/", RegisterView.as_view(), name="register"),
    path(
        "auth/refresh-token/",
        OrgAwareTokenRefreshView.as_view(),
        name="token_refresh",
    ),
    path("auth/me/", MeView.as_view(), name="me"),
    path("agent/nanobot-credential/", NanobotCredentialView.as_view(), name="nanobot_credential"),
    path("agent/mcp-token/", McpTokenExchangeView.as_view(), name="mcp_token_exchange"),
    path("agent/website-lead/", WebsiteLeadCaptureView.as_view(), name="website_lead_capture"),
    path("auth/profile/", ProfileDetailView.as_view(), name="profile_detail"),
    path("auth/switch-org/", OrgSwitchView.as_view(), name="switch_org"),

    # Organization and profile management
    path("org/", OrgProfileCreateView.as_view()),
    path("org/settings/", OrgSettingsView.as_view(), name="org_settings"),
    path("org/<str:pk>/", OrgUpdateView.as_view()),
    path("profile/", ProfileView.as_view()),
    # User management
    path("users/get-teams-and-users/", GetTeamsAndUsersView.as_view()),
    path("users/", UsersListView.as_view()),
    path("user/<str:pk>/", UserDetailView.as_view()),
    path("user/<str:pk>/status/", UserStatusView.as_view()),
    path("user/<str:pk>/password/", UserPasswordView.as_view()),
    # Documents
    path("documents/", DocumentListView.as_view()),
    path("documents/<str:pk>/", DocumentDetailView.as_view()),
    # API Settings
    path("api-settings/", DomainList.as_view()),
    path("api-settings/<str:pk>/", DomainDetailView.as_view()),
    # Activities (for dashboard recent activities)
    path("activities/", ActivityListView.as_view(), name="activities"),
    # Lightweight dropdown options (ids + names) for the list pages
    path("options/", OptionsView.as_view(), name="options"),
    # Teams (merged from teams app)
    path("teams/", TeamsListView.as_view()),
    path("teams/<str:pk>/", TeamsDetailView.as_view()),
    # Tags
    path("tags/", TagsListView.as_view()),
    path("tags/<str:pk>/", TagsDetailView.as_view()),
    path("tags/<str:pk>/restore/", TagsRestoreView.as_view()),
]
