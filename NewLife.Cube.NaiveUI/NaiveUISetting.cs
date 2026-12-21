using System.ComponentModel;
using NewLife.Configuration;
using XCode.Configuration;

namespace NewLife.Cube;

/// <summary>NaiveUI skin settings</summary>
/// <remarks>Source text is English; translations live in Locales/*.yml and are resolved per request language.</remarks>
[DisplayName("NaiveUI skin settings")]
[Description("NaiveUI skin specific settings, stored in the parameter dictionary")]
[Config("NaiveUI")]
public class NaiveUISetting : Config<NaiveUISetting>
{
    /// <summary>Point to the parameter dictionary table</summary>
    static NaiveUISetting() => Provider = new DbConfigProvider { UserId = 0, Category = "NaiveUI" };

    /// <summary>Default theme. light - light mode; dark - dark mode; system - follow the browser preference</summary>
    [Description("Default theme. light - light mode; dark - dark mode; system - follow the browser preference")]
    [Category("Appearance")]
    public String DefaultTheme { get; set; } = "system";
}
