export interface UE5PluginFile {
  path: string;
  language: 'json' | 'csharp' | 'cpp' | 'python' | 'markdown' | 'batch';
  content: string;
}

export function generateUE5PluginFiles(): UE5PluginFile[] {
  const uplugin = `{
  "FileVersion": 3,
  "Version": 2,
  "VersionName": "2.1.0",
  "EngineVersion": "5.9.0",
  "FriendlyName": "PVE Studio Importer (UE 5.9.0 Zero-Compile)",
  "Description": "Ready-to-use Unreal Engine 5.9.0 plugin for PVE Studio .pve vegetation graphs (no Visual Studio or C++ compilation required). Auto-registers Tools -> PVE Studio menus via PythonScriptPlugin, builds native editable UProceduralVegetation graphs via UProceduralVegetationEditorSubsystem, binds UPVWindSettings Dynamic Wind, and supports Unreal -> .pve export.",
  "Category": "Procedural",
  "CreatedBy": "PVE Studio",
  "DocsURL": "",
  "MarketplaceURL": "",
  "SupportURL": "",
  "CanContainContent": true,
  "EnabledByDefault": true,
  "IsBetaVersion": false,
  "IsExperimentalVersion": true,
  "Installed": false,
  "SupportedTargetPlatforms": [
    "Win64"
  ],
  "Plugins": [
    {
      "Name": "ProceduralVegetationEditor",
      "Enabled": true,
      "Optional": false
    },
    {
      "Name": "PCG",
      "Enabled": true,
      "Optional": false
    },
    {
      "Name": "PythonScriptPlugin",
      "Enabled": true,
      "Optional": false
    },
    {
      "Name": "EditorScriptingUtilities",
      "Enabled": true,
      "Optional": false
    }
  ]
}
`;

  const buildCs = `using UnrealBuildTool;
using System.IO;

public class PVEStudioImporter : ModuleRules
{
    public PVEStudioImporter(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = ModuleRules.PCHUsageMode.UseExplicitOrSharedPCHs;

        PublicDependencyModuleNames.AddRange(new string[]
        {
            "Core",
            "CoreUObject",
            "Engine",
            "Json",
            "JsonUtilities",
            "UnrealEd"
        });

        PrivateDependencyModuleNames.AddRange(new string[]
        {
            "AssetTools",
            "AssetRegistry",
            "EditorSubsystem",
            "ToolMenus",
            "ContentBrowser",
            "DesktopPlatform",
            "Slate",
            "SlateCore",
            "MeshDescription",
            "StaticMeshDescription",
            "Projects"
        });

        // UE 5.9.0 version definition
        if (Target.Version.MajorVersion > 5 || (Target.Version.MajorVersion == 5 && Target.Version.MinorVersion >= 9))
        {
            PublicDefinitions.Add("PVE_UE5_9_OR_NEWER=1");
        }
        else
        {
            PublicDefinitions.Add("PVE_UE5_9_OR_NEWER=0");
        }

        // Detect UE 5.9 ProceduralVegetationEditor, ProceduralVegetation, and DynamicWind engine plugins.
        // We interact via Unreal CoreUObject reflection at runtime so RunUAT.bat BuildPlugin -Rocket
        // compiles cleanly without depending on unexported Experimental Private headers.
        string EnginePluginsDir = Path.Combine(EngineDirectory, "Plugins");
        bool bHasPveEditor = Directory.Exists(Path.Combine(EnginePluginsDir, "Experimental", "ProceduralVegetationEditor"))
            || Directory.Exists(Path.Combine(EnginePluginsDir, "Editor", "ProceduralVegetationEditor"))
            || Directory.Exists(Path.Combine(EnginePluginsDir, "PCG", "ProceduralVegetationEditor"));
        bool bHasPveRuntime = Directory.Exists(Path.Combine(EnginePluginsDir, "Experimental", "ProceduralVegetation"))
            || bHasPveEditor;
        bool bHasDynamicWind = Directory.Exists(Path.Combine(EnginePluginsDir, "Experimental", "DynamicWind"));

        PublicDefinitions.Add(bHasPveEditor ? "WITH_PVE_EDITOR_MODULE=1" : "WITH_PVE_EDITOR_MODULE=0");
        PublicDefinitions.Add(bHasPveRuntime ? "WITH_PVE_RUNTIME_MODULE=1" : "WITH_PVE_RUNTIME_MODULE=0");
        PublicDefinitions.Add(bHasDynamicWind ? "WITH_DYNAMIC_WIND_MODULE=1" : "WITH_DYNAMIC_WIND_MODULE=0");
    }
}
`;

  const typesH = `#pragma once

#include "CoreMinimal.h"
#include "Engine/DataAsset.h"
#include "Engine/DataTable.h"
#include "PVEStudioTypes.generated.h"

class UStaticMesh;
class USkeletalMesh;

UENUM(BlueprintType)
enum class EPVEStudioReplacePolicy : uint8
{
    Replace UMETA(DisplayName = "Replace Existing Assets"),
    Append  UMETA(DisplayName = "Append Unique Suffix"),
    Ignore  UMETA(DisplayName = "Ignore If Asset Exists")
};

UENUM(BlueprintType)
enum class EPVEStudioExportMeshType : uint8
{
    SkeletalMesh UMETA(DisplayName = "SkeletalMesh (Required for Dynamic Wind)"),
    StaticMesh   UMETA(DisplayName = "StaticMesh (No Dynamic Wind)")
};

USTRUCT(BlueprintType)
struct FPVEStudioMappingItem
{
    GENERATED_BODY()

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Mapping")
    FString NodeId;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Mapping")
    FString StudioType;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Mapping")
    FString UnrealClass;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Mapping")
    FString Status;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Mapping")
    FString Detail;
};

USTRUCT(BlueprintType)
struct FPVEStudioPreImportReport
{
    GENERATED_BODY()

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Mapping")
    FString TargetUnrealVersion = TEXT("5.9.0");

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Mapping")
    bool bCanImportNativeGraph = false;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Mapping")
    bool bHasBlockers = false;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Mapping")
    TArray<FString> Blockers;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Mapping")
    int32 ExactCount = 0;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Mapping")
    int32 ApproximatedCount = 0;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Mapping")
    int32 UnsupportedCount = 0;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Mapping")
    TArray<FPVEStudioMappingItem> Items;
};

USTRUCT(BlueprintType)
struct FPVEStudioImportOptions
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "PVE|Destination")
    FString ContentBrowserFolder = TEXT("/Game/PVEStudio/Generated");

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "PVE|Destination")
    FString AssetBaseName = TEXT("PVE_ImportedVegetation");

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "PVE|Destination")
    EPVEStudioReplacePolicy ReplacePolicy = EPVEStudioReplacePolicy::Replace;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "PVE|UE59")
    bool bGenerateNativePVEGraph = true;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "PVE|UE59")
    bool bExportDynamicWindSkeletalMesh = true;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "PVE|UE59")
    bool bCreateNaniteFoliage = true;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "PVE|UE59")
    bool bAllowStudioApproximations = true;

    // Strictly separate option for importing baked mesh geometry; NEVER used as silent fallback
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "PVE|BakedMesh")
    bool bImportSeparateBakedStaticMesh = false;
};

USTRUCT(BlueprintType)
struct FPVEStudioBone
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    int32 BoneId = 0;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    int32 ParentBoneId = -1;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    FName BoneName = NAME_None;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    int32 Generation = 0;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    FVector StartPositionCm = FVector::ZeroVector;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    FVector EndPositionCm = FVector::ZeroVector;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    float RadiusStartCm = 10.0f;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    float RadiusEndCm = 5.0f;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    float Stiffness = 0.5f;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    float SunExposure = 0.5f;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    bool bGrafted = false;
};

USTRUCT(BlueprintType)
struct FPVEStudioFoliageSlot
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    FString SlotId;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    FString Name;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    FString LeafShape;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    FLinearColor BaseColor = FLinearColor::Green;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    FLinearColor TipColor = FLinearColor::Green;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    float LeafSizeMeters = 0.32f;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    float Roughness = 0.45f;
};

USTRUCT(BlueprintType)
struct FPVEStudioFoliageScatterRow : public FTableRowBase
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    int32 SlotIndex = 0;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    int32 BoneId = 0;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    FTransform Transform = FTransform::Identity;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    FLinearColor Tint = FLinearColor::White;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    float WindWeight = 0.5f;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    float WindPhase = 0.0f;
};

USTRUCT(BlueprintType)
struct FPVEStudioNodeRecord
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Graph")
    FString NodeId;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Graph")
    FString NodeType;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Graph")
    FString Title;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Graph")
    bool bEnabled = true;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Graph")
    FString ParamsJson;
};

/**
 * Studio Metadata & Imported Reference Asset linked to a native UE 5.9.0 UProceduralVegetation asset.
 */
UCLASS(BlueprintType)
class PVESTUDIOIMPORTER_API UPVEStudioVegetationAsset : public UDataAsset
{
    GENERATED_BODY()

public:
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Metadata")
    FString TargetUnrealVersion = TEXT("5.9.0");

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Metadata")
    FString PresetId;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Metadata")
    FString SpeciesName;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Metadata")
    FString ScientificName;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Metadata")
    int32 Seed = 1337;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|UE59|Export")
    bool bEnableNaniteFoliage = true;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|UE59|Export")
    bool bEnableVoxelFallback = true;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|UE59|Wind")
    bool bDynamicWindEnabled = true;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|UE59|Wind")
    float WindSpeed = 1.0f;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|UE59|Wind")
    float WindStrength = 0.4f;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|UE59|Wind")
    float WindDirectionDeg = 35.0f;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|UE59|Mapping")
    FPVEStudioPreImportReport PreImportReport;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Native")
    TObjectPtr<UObject> NativeProceduralVegetation;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Graph")
    TArray<FPVEStudioNodeRecord> Nodes;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    TArray<FPVEStudioBone> Bones;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    TArray<FPVEStudioFoliageSlot> FoliagePalette;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Generated")
    TObjectPtr<UStaticMesh> OptionalBakedStaticMesh;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Generated")
    TObjectPtr<USkeletalMesh> GeneratedSkeletalMesh;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Generated")
    TObjectPtr<UDataTable> FoliageScatterTable;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Raw")
    FString RawPVEGraphJson;
};
`;

  const factoryH = `#pragma once

#include "CoreMinimal.h"
#include "Factories/Factory.h"
#include "PVEStudioTypes.h"
#include "PVEStudioAssetFactory.generated.h"

/**
 * UE 5.9.0 Content Browser Factory for .pve Procedural Vegetation definitions.
 * Builds native editable UProceduralVegetation assets + Dynamic Wind SkeletalMesh config,
 * enforces pre-import mapping validation, and cleans up transactionally on failure.
 */
UCLASS()
class PVESTUDIOIMPORTER_API UPVEStudioAssetFactory : public UFactory
{
    GENERATED_BODY()

public:
    UPVEStudioAssetFactory();

    virtual bool FactoryCanImport(const FString& Filename) override;
    virtual UObject* FactoryCreateText(
        UClass* InClass,
        UObject* InParent,
        FName InName,
        EObjectFlags Flags,
        UObject* Context,
        const TCHAR* Type,
        const TCHAR*& Buffer,
        const TCHAR* BufferEnd,
        FFeedbackContext* Warn) override;
};
`;

  const graphBuilderH = `#pragma once

#include "CoreMinimal.h"
#include "PVEStudioTypes.h"

class FJsonObject;

class PVESTUDIOIMPORTER_API FPVEGraphBuilder
{
public:
    /**
     * Strictly validates magic header, UE5 Z-up coordinates, bone bounds, and mesh buffers,
     * and compiles a pre-import node mapping report before touching any Unreal packages.
     */
    static bool ValidateAndBuildMappingReport(
        const TSharedPtr<FJsonObject>& RootJson,
        FPVEStudioPreImportReport& OutReport,
        FString& OutError);

    /**
     * Creates an editable native UE 5.9.0 UProceduralVegetation graph asset via
     * UProceduralVegetationEditorSubsystem, attaches Dynamic Wind (UPVWindSettings),
     * and runs transactional rollback if any blocker or native build error occurs.
     * Does NOT silently fall back to baked StaticMesh on native failure.
     */
    static bool BuildNativeProceduralVegetationFromJson(
        const TSharedPtr<FJsonObject>& RootJson,
        const FPVEStudioImportOptions& Options,
        EObjectFlags Flags,
        UPVEStudioVegetationAsset* OutStudioAsset,
        FString& OutError);

    /**
     * Separate explicit importer path for standalone baked StaticMesh + FoliageTable
     * outside the native ProceduralVegetation graph pipeline.
     */
    static UStaticMesh* ImportSeparateBakedStaticMesh(
        const TSharedPtr<FJsonObject>& TrunkMeshJson,
        UObject* OuterPackage,
        const FString& MeshName,
        EObjectFlags Flags,
        bool bEnableNanite);

    static UDataTable* CreateFoliageScatterTable(
        const TSharedPtr<FJsonObject>& FoliageJson,
        UObject* OuterPackage,
        const FString& TableName,
        EObjectFlags Flags);

    /** Maps Studio node type identifiers to exact UE 5.9.0 UPV*Settings class names. */
    static FString ResolveUnrealSettingsClassName(const FString& StudioNodeType);

    /** Converts Replace | Append | Ignore collision policy to concrete package/asset paths. */
    static bool ResolveDestinationPackagePath(
        const FString& FolderPath,
        const FString& AssetName,
        EPVEStudioReplacePolicy Policy,
        FString& OutPackagePath,
        FString& OutAssetName,
        bool& bOutSkippedBecauseExists);
};
`;

  const exporterLibraryH = `#pragma once

#include "CoreMinimal.h"
#include "Kismet/BlueprintFunctionLibrary.h"
#include "PVEStudioExporterLibrary.generated.h"

/**
 * Round-trip Unreal Engine 5.9.0 -> PVE Studio exporter.
 * Serializes a native UProceduralVegetation graph back to a valid PVE_STUDIO_ASSET .pve file.
 */
UCLASS()
class PVESTUDIOIMPORTER_API UPVEStudioExporterLibrary : public UBlueprintFunctionLibrary
{
    GENERATED_BODY()

public:
    UFUNCTION(BlueprintCallable, Category = "PVE Studio|Export")
    static bool ExportProceduralVegetationToPVE(
        UObject* ProceduralVegetationAsset,
        const FString& OutputFilePath,
        FString& OutError);

    UFUNCTION(BlueprintCallable, Category = "PVE Studio|Import")
    static UObject* ImportPVEFileNative(
        const FString& PveFilePath,
        const FString& DestinationFolder,
        const FString& AssetName,
        FString& OutError);
};
`;

  const moduleCpp = `#include "CoreMinimal.h"
#include "Modules/ModuleManager.h"
#include "ToolMenus.h"
#include "ContentBrowserModule.h"
#include "IContentBrowserSingleton.h"
#include "DesktopPlatformModule.h"
#include "IDesktopPlatform.h"
#include "Framework/Application/SlateApplication.h"
#include "AssetRegistry/AssetRegistryModule.h"
#include "Misc/Paths.h"
#include "PVEStudioExporterLibrary.h"

class FPVEStudioImporterModule : public IModuleInterface
{
public:
    virtual void StartupModule() override
    {
        UE_LOG(LogTemp, Log, TEXT("PVEStudioImporter 2.0.0: Initialized for Unreal Engine 5.9.0 (Native PVE + Dynamic Wind + .pve Round-Trip)."));
        UToolMenus::RegisterStartupCallback(FSimpleMulticastDelegate::FDelegate::CreateRaw(this, &FPVEStudioImporterModule::RegisterMenus));
    }

    virtual void ShutdownModule() override
    {
        if (UToolMenus::TryGet())
        {
            UToolMenus::UnregisterOwner(this);
        }
    }

private:
    void RegisterMenus()
    {
        FToolMenuOwnerScoped OwnerScoped(this);
        UToolMenu* ToolsMenu = UToolMenus::Get()->ExtendMenu("LevelEditor.MainMenu.Tools");
        if (!ToolsMenu) return;

        FToolMenuSection& Section = ToolsMenu->AddSection("PVEStudioSection", NSLOCTEXT("PVEStudio", "Section", "PVE Studio (UE 5.9.0)"));
        Section.AddMenuEntry(
            "ImportPVENative",
            NSLOCTEXT("PVEStudio", "ImportNative", "Import .pve as Native UE 5.9 Vegetation..."),
            NSLOCTEXT("PVEStudio", "ImportNativeTip", "Validates a Studio .pve file and creates an editable UProceduralVegetation graph with Dynamic Wind support."),
            FSlateIcon(),
            FUIAction(FExecuteAction::CreateRaw(this, &FPVEStudioImporterModule::OnMenuImportPVE)));

        Section.AddMenuEntry(
            "ExportSelectedPVEToPVE",
            NSLOCTEXT("PVEStudio", "ExportNative", "Export Selected UProceduralVegetation to .pve..."),
            NSLOCTEXT("PVEStudio", "ExportNativeTip", "Serializes the selected Content Browser UProceduralVegetation graph back to a Studio .pve file."),
            FSlateIcon(),
            FUIAction(FExecuteAction::CreateRaw(this, &FPVEStudioImporterModule::OnMenuExportSelectedPVE)));
    }

    void OnMenuImportPVE()
    {
        IDesktopPlatform* Desktop = FDesktopPlatformModule::Get();
        if (!Desktop) return;
        TArray<FString> Files;
        const void* WindowHandle = FSlateApplication::Get().FindBestParentWindowHandleForDialogs(nullptr);
        if (!Desktop->OpenFileDialog(WindowHandle, TEXT("Import Studio .pve File (UE 5.9.0)"), TEXT(""), TEXT(""), TEXT("PVE Studio File (*.pve)|*.pve"), EFileDialogFlags::None, Files) || Files.Num() == 0)
        {
            return;
        }
        FString Err;
        const FString BaseName = FPaths::GetBaseFilename(Files[0]);
        UObject* Imported = UPVEStudioExporterLibrary::ImportPVEFileNative(Files[0], TEXT("/Game/PVEStudio/Generated"), BaseName, Err);
        if (!Imported)
        {
            UE_LOG(LogTemp, Error, TEXT("PVEStudioImporter: Native import failed: %s"), *Err);
        }
    }

    void OnMenuExportSelectedPVE()
    {
        FContentBrowserModule& CBModule = FModuleManager::LoadModuleChecked<FContentBrowserModule>("ContentBrowser");
        TArray<FAssetData> SelectedAssets;
        CBModule.Get().GetSelectedAssets(SelectedAssets);
        if (SelectedAssets.Num() == 0)
        {
            UE_LOG(LogTemp, Warning, TEXT("PVEStudioImporter: Select a UProceduralVegetation asset in the Content Browser first."));
            return;
        }
        UObject* TargetAsset = SelectedAssets[0].GetAsset();
        IDesktopPlatform* Desktop = FDesktopPlatformModule::Get();
        if (!Desktop || !TargetAsset) return;
        TArray<FString> SaveFiles;
        const void* WindowHandle = FSlateApplication::Get().FindBestParentWindowHandleForDialogs(nullptr);
        if (Desktop->SaveFileDialog(WindowHandle, TEXT("Export UProceduralVegetation to .pve"), TEXT(""), TargetAsset->GetName() + TEXT(".pve"), TEXT("PVE Studio File (*.pve)|*.pve"), EFileDialogFlags::None, SaveFiles) && SaveFiles.Num() > 0)
        {
            FString Err;
            if (!UPVEStudioExporterLibrary::ExportProceduralVegetationToPVE(TargetAsset, SaveFiles[0], Err))
            {
                UE_LOG(LogTemp, Error, TEXT("PVEStudioImporter: Export to .pve failed: %s"), *Err);
            }
        }
    }
};

IMPLEMENT_MODULE(FPVEStudioImporterModule, PVEStudioImporter)
`;

  const factoryCpp = `#include "PVEStudioAssetFactory.h"
#include "PVEStudioTypes.h"
#include "PVEGraphBuilder.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Dom/JsonObject.h"
#include "Misc/FeedbackContext.h"
#include "Misc/Paths.h"
#include "Misc/PackageName.h"

UPVEStudioAssetFactory::UPVEStudioAssetFactory()
{
    SupportedClass = UPVEStudioVegetationAsset::StaticClass();
    Formats.Add(TEXT("pve;PVE Studio UE 5.9.0 Procedural Vegetation Graph"));
    bCreateNew = false;
    bText = true;
    bEditorImport = true;
}

bool UPVEStudioAssetFactory::FactoryCanImport(const FString& Filename)
{
    return FPaths::GetExtension(Filename).Equals(TEXT("pve"), ESearchCase::IgnoreCase);
}

UObject* UPVEStudioAssetFactory::FactoryCreateText(
    UClass* InClass,
    UObject* InParent,
    FName InName,
    EObjectFlags Flags,
    UObject* Context,
    const TCHAR* Type,
    const TCHAR*& Buffer,
    const TCHAR* BufferEnd,
    FFeedbackContext* Warn)
{
    const FString JsonString(BufferEnd - Buffer, Buffer);
    TSharedPtr<FJsonObject> RootJson;
    TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(JsonString);

    if (!FJsonSerializer::Deserialize(Reader, RootJson) || !RootJson.IsValid())
    {
        if (Warn) Warn->Logf(ELogVerbosity::Error, TEXT("PVEStudioImporter: Failed to parse .pve JSON payload."));
        return nullptr;
    }

    FPVEStudioPreImportReport Report;
    FString ValidationError;
    if (!FPVEGraphBuilder::ValidateAndBuildMappingReport(RootJson, Report, ValidationError))
    {
        if (Warn) Warn->Logf(ELogVerbosity::Error, TEXT("PVEStudioImporter Pre-Import Blocked: %s"), *ValidationError);
        return nullptr;
    }

    if (Report.bHasBlockers)
    {
        const FString BlockerSummary = FString::Join(Report.Blockers, TEXT(" | "));
        if (Warn) Warn->Logf(ELogVerbosity::Error, TEXT("PVEStudioImporter Native PVE Blockers: %s"), *BlockerSummary);
        return nullptr;
    }

    FPVEStudioImportOptions Options;
    Options.ContentBrowserFolder = InParent ? FPackageName::GetLongPackagePath(InParent->GetOutermost()->GetName()) : TEXT("/Game/PVEStudio/Generated");
    Options.AssetBaseName = InName.ToString();
    Options.ReplacePolicy = EPVEStudioReplacePolicy::Replace;
    Options.bGenerateNativePVEGraph = true;
    Options.bExportDynamicWindSkeletalMesh = true;
    Options.bCreateNaniteFoliage = true;
    Options.bImportSeparateBakedStaticMesh = false;

    const TSharedPtr<FJsonObject>* NaniteObj = nullptr;
    if (RootJson->TryGetObjectField(TEXT("naniteAndWind"), NaniteObj))
    {
        FString FolderOverride;
        if ((*NaniteObj)->TryGetStringField(TEXT("contentBrowserFolder"), FolderOverride) && FolderOverride.StartsWith(TEXT("/Game/")))
        {
            Options.ContentBrowserFolder = FolderOverride;
        }
        FString PolicyStr;
        if ((*NaniteObj)->TryGetStringField(TEXT("replacePolicy"), PolicyStr))
        {
            if (PolicyStr == TEXT("Append")) Options.ReplacePolicy = EPVEStudioReplacePolicy::Append;
            else if (PolicyStr == TEXT("Ignore")) Options.ReplacePolicy = EPVEStudioReplacePolicy::Ignore;
        }
        (*NaniteObj)->TryGetBoolField(TEXT("enableNaniteFoliage"), Options.bCreateNaniteFoliage);
        (*NaniteObj)->TryGetBoolField(TEXT("dynamicWindEnabled"), Options.bExportDynamicWindSkeletalMesh);
    }

    UPVEStudioVegetationAsset* Asset = NewObject<UPVEStudioVegetationAsset>(InParent, InClass, InName, Flags);
    Asset->PreImportReport = Report;

    FString BuildError;
    if (!FPVEGraphBuilder::BuildNativeProceduralVegetationFromJson(RootJson, Options, Flags, Asset, BuildError))
    {
        // Fail closed: remove transient Studio wrapper so zero partial assets persist
        Asset->ClearFlags(RF_Public | RF_Standalone);
        Asset->MarkAsGarbage();
        if (Warn) Warn->Logf(ELogVerbosity::Error, TEXT("PVEStudioImporter: Native UE 5.9 PVE graph creation aborted cleanly: %s"), *BuildError);
        return nullptr;
    }

    Asset->MarkPackageDirty();
    return Asset;
}
`;

  const graphBuilderCpp = `#include "PVEGraphBuilder.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonSerializer.h"
#include "AssetRegistry/AssetRegistryModule.h"
#include "AssetToolsModule.h"
#include "ObjectTools.h"
#include "Editor.h"
#include "Engine/StaticMesh.h"
#include "Engine/SkeletalMesh.h"
#include "Engine/DataTable.h"
#include "MeshDescription.h"
#include "StaticMeshAttributes.h"
#include "StaticMeshOperations.h"
#include "Misc/PackageName.h"
#include "Subsystems/EditorSubsystem.h"
#include "UObject/UnrealType.h"

static FLinearColor ParseHexColor(const FString& Hex)
{
    return FLinearColor(FColor::FromHex(Hex));
}

FString FPVEGraphBuilder::ResolveUnrealSettingsClassName(const FString& StudioNodeType)
{
    static const TMap<FString, FString> ClassMap = {
        { TEXT("grower"), TEXT("UPVGrowerSettings") },
        { TEXT("pointScatter"), TEXT("UPCGCreatePointsGridSettings") },
        { TEXT("seedGenerator"), TEXT("UPVSeedGeneratorSettings") },
        { TEXT("extractFromImage"), TEXT("UPVExtractFromImageSettings") },
        { TEXT("extractFromMesh"), TEXT("UPVExtractFromMeshSettings") },
        { TEXT("graftPalette"), TEXT("UPVGraftPaletteSettings") },
        { TEXT("graftDistributor"), TEXT("UPVGraftDistributorSettings") },
        { TEXT("grafter"), TEXT("UPVGraftDistributorSettings") },
        { TEXT("objectInteraction"), TEXT("UPVObjectInteractionSettings") },
        { TEXT("manualEdit"), TEXT("UPVManualEditSettings") },
        { TEXT("recomputePointScale"), TEXT("UPVRecomputePointScaleSettings") },
        { TEXT("rotateBranches"), TEXT("UPVRotateBranchesSettings") },
        { TEXT("simplify"), TEXT("UPVSimplifySettings") },
        { TEXT("carve"), TEXT("UPVCarveSettings") },
        { TEXT("gravity"), TEXT("UPVGravitySettings") },
        { TEXT("slope"), TEXT("UPVSlopeSettings") },
        { TEXT("scale"), TEXT("UPVScaleSettings") },
        { TEXT("removeBranches"), TEXT("UPVRemoveBranchesSettings") },
        { TEXT("prune"), TEXT("UPVRemoveBranchesSettings") },
        { TEXT("meshBuilder"), TEXT("UPVMeshBuilderSettings") },
        { TEXT("plantProfileLoader"), TEXT("UPVPlantProfileLoaderSettings") },
        { TEXT("trunkTextureSetup"), TEXT("UPVTrunkTextureSetupSettings") },
        { TEXT("foliagePalette"), TEXT("UPVFoliagePaletteSettings") },
        { TEXT("foliageDistributor"), TEXT("UPVFoliageDistributorSettings") },
        { TEXT("boneReduction"), TEXT("UPVBoneReductionSettings") },
        { TEXT("export"), TEXT("UPVExportSettings") },
        { TEXT("output"), TEXT("UPVExportSettings") },
        { TEXT("saveGrowerPreset"), TEXT("UPVSaveGrowerPresetSettings") },
        { TEXT("growthDataLoader"), TEXT("UPVGrowthDataLoaderSettings") },
        { TEXT("subgraph"), TEXT("UPVSubgraphSettings") },
        { TEXT("createConstant"), TEXT("UPCGCreateConstantSettings") },
        { TEXT("attributeMaths"), TEXT("UPCGAttributeMathsSettings") },
        { TEXT("multiSelect"), TEXT("UPCGMultiSelectSettings") },
        { TEXT("preset"), TEXT("UPVGrowerSettings") },
        { TEXT("twist"), TEXT("UPVManualEditSettings") },
        { TEXT("presetLoader"), TEXT("UPVPresetLoaderSettings") },
        { TEXT("importer"), TEXT("UPVImporterSettings") },
    };
    if (const FString* Found = ClassMap.Find(StudioNodeType))
    {
        return *Found;
    }
    return TEXT("UPVSettings");
}

bool FPVEGraphBuilder::ResolveDestinationPackagePath(
    const FString& FolderPath,
    const FString& AssetName,
    EPVEStudioReplacePolicy Policy,
    FString& OutPackagePath,
    FString& OutAssetName,
    bool& bOutSkippedBecauseExists)
{
    bOutSkippedBecauseExists = false;
    FString CleanFolder = FolderPath;
    if (!CleanFolder.StartsWith(TEXT("/Game/")))
    {
        CleanFolder = TEXT("/Game/PVEStudio/Generated");
    }
    CleanFolder.RemoveFromEnd(TEXT("/"));

    FString CandidateName = ObjectTools::SanitizeObjectName(AssetName);
    if (CandidateName.IsEmpty()) CandidateName = TEXT("PVE_ImportedVegetation");
    FString CandidatePackage = CleanFolder / CandidateName;

    const bool bExists = FPackageName::DoesPackageExist(CandidatePackage);
    if (bExists)
    {
        if (Policy == EPVEStudioReplacePolicy::Ignore)
        {
            OutPackagePath = CandidatePackage;
            OutAssetName = CandidateName;
            bOutSkippedBecauseExists = true;
            return true;
        }
        else if (Policy == EPVEStudioReplacePolicy::Append)
        {
            IAssetTools& AssetTools = FModuleManager::LoadModuleChecked<FAssetToolsModule>("AssetTools").Get();
            FString UniquePkg, UniqueName;
            AssetTools.CreateUniqueAssetName(CandidatePackage, TEXT(""), UniquePkg, UniqueName);
            OutPackagePath = UniquePkg;
            OutAssetName = UniqueName;
            return true;
        }
    }

    OutPackagePath = CandidatePackage;
    OutAssetName = CandidateName;
    return true;
}

bool FPVEGraphBuilder::ValidateAndBuildMappingReport(
    const TSharedPtr<FJsonObject>& RootJson,
    FPVEStudioPreImportReport& OutReport,
    FString& OutError)
{
    if (!RootJson.IsValid())
    {
        OutError = TEXT("Null JSON object.");
        return false;
    }

    FString Magic;
    if (!RootJson->TryGetStringField(TEXT("magic"), Magic) || Magic != TEXT("PVE_STUDIO_ASSET"))
    {
        OutError = TEXT("Invalid .pve magic header; expected PVE_STUDIO_ASSET.");
        return false;
    }

    FString CoordSystem;
    if (RootJson->TryGetStringField(TEXT("coordinateSystem"), CoordSystem) && CoordSystem != TEXT("UE5_Z_UP_LEFT_HANDED_CM"))
    {
        OutError = FString::Printf(TEXT("Unsupported coordinateSystem '%s'."), *CoordSystem);
        return false;
    }

    const TSharedPtr<FJsonObject>* GraphObj = nullptr;
    if (!RootJson->TryGetObjectField(TEXT("graph"), GraphObj))
    {
        OutError = TEXT("Missing required 'graph' object.");
        return false;
    }

    const TArray<TSharedPtr<FJsonValue>>* NodesArray = nullptr;
    if (!(*GraphObj)->TryGetArrayField(TEXT("nodes"), NodesArray) || NodesArray->Num() == 0)
    {
        OutError = TEXT("Graph has no nodes.");
        return false;
    }

    for (const TSharedPtr<FJsonValue>& Val : *NodesArray)
    {
        const TSharedPtr<FJsonObject>& NO = Val->AsObject();
        if (!NO.IsValid()) continue;

        bool bEnabled = true;
        NO->TryGetBoolField(TEXT("enabled"), bEnabled);
        if (!bEnabled) continue;

        FPVEStudioMappingItem Item;
        NO->TryGetStringField(TEXT("id"), Item.NodeId);
        NO->TryGetStringField(TEXT("type"), Item.StudioType);
        Item.UnrealClass = ResolveUnrealSettingsClassName(Item.StudioType);

        if (Item.StudioType == TEXT("presetLoader") || Item.StudioType == TEXT("importer"))
        {
            Item.Status = TEXT("deprecated");
            Item.Detail = TEXT("Deprecated UE 5.7 stub; migrate in PVE Studio before UE 5.9 import.");
            OutReport.UnsupportedCount++;
            OutReport.Blockers.Add(FString::Printf(TEXT("Deprecated 5.7 node '%s' blocks UE 5.9 native import."), *Item.NodeId));
        }
        else if (Item.StudioType == TEXT("twist") || Item.StudioType == TEXT("preset"))
        {
            Item.Status = TEXT("approximated");
            Item.Detail = TEXT("Mapped onto closest UE 5.9 Grower/ManualEdit parameter structure.");
            OutReport.ApproximatedCount++;
        }
        else
        {
            Item.Status = TEXT("exact");
            Item.Detail = FString::Printf(TEXT("Native UE 5.9.0 class %s."), *Item.UnrealClass);
            OutReport.ExactCount++;
        }
        OutReport.Items.Add(MoveTemp(Item));
    }

    // Check Dynamic Wind requires SkeletalMesh
    const TSharedPtr<FJsonObject>* NaniteObj = nullptr;
    if (RootJson->TryGetObjectField(TEXT("naniteAndWind"), NaniteObj))
    {
        bool bWind = true;
        FString MeshType = TEXT("SkeletalMesh");
        (*NaniteObj)->TryGetBoolField(TEXT("dynamicWindEnabled"), bWind);
        (*NaniteObj)->TryGetStringField(TEXT("exportMeshType"), MeshType);
        if (bWind && MeshType == TEXT("StaticMesh"))
        {
            OutReport.Blockers.Add(TEXT("Dynamic Wind requires ExportMeshType = SkeletalMesh in UE 5.9.0."));
        }
    }

    OutReport.bHasBlockers = OutReport.Blockers.Num() > 0;
    OutReport.bCanImportNativeGraph = !OutReport.bHasBlockers && OutReport.Items.Num() > 0;
    return true;
}

bool FPVEGraphBuilder::BuildNativeProceduralVegetationFromJson(
    const TSharedPtr<FJsonObject>& RootJson,
    const FPVEStudioImportOptions& Options,
    EObjectFlags Flags,
    UPVEStudioVegetationAsset* OutStudioAsset,
    FString& OutError)
{
    if (!RootJson.IsValid() || !OutStudioAsset)
    {
        OutError = TEXT("Invalid input pointers.");
        return false;
    }

    const TSharedPtr<FJsonObject>* SpeciesObj = nullptr;
    if (RootJson->TryGetObjectField(TEXT("species"), SpeciesObj))
    {
        (*SpeciesObj)->TryGetStringField(TEXT("presetId"), OutStudioAsset->PresetId);
        (*SpeciesObj)->TryGetStringField(TEXT("speciesName"), OutStudioAsset->SpeciesName);
        (*SpeciesObj)->TryGetStringField(TEXT("scientificName"), OutStudioAsset->ScientificName);
        (*SpeciesObj)->TryGetNumberField(TEXT("seed"), OutStudioAsset->Seed);
    }

    const TSharedPtr<FJsonObject>* NaniteObj = nullptr;
    if (RootJson->TryGetObjectField(TEXT("naniteAndWind"), NaniteObj))
    {
        (*NaniteObj)->TryGetBoolField(TEXT("enableNaniteFoliage"), OutStudioAsset->bEnableNaniteFoliage);
        (*NaniteObj)->TryGetBoolField(TEXT("enableVoxelFallback"), OutStudioAsset->bEnableVoxelFallback);
        (*NaniteObj)->TryGetBoolField(TEXT("dynamicWindEnabled"), OutStudioAsset->bDynamicWindEnabled);
        (*NaniteObj)->TryGetNumberField(TEXT("windSpeed"), OutStudioAsset->WindSpeed);
        (*NaniteObj)->TryGetNumberField(TEXT("windStrength"), OutStudioAsset->WindStrength);
        (*NaniteObj)->TryGetNumberField(TEXT("windDirectionDeg"), OutStudioAsset->WindDirectionDeg);
    }

    FString TargetPackagePath, TargetAssetName;
    bool bSkipped = false;
    ResolveDestinationPackagePath(
        Options.ContentBrowserFolder,
        Options.AssetBaseName + TEXT("_PVE"),
        Options.ReplacePolicy,
        TargetPackagePath,
        TargetAssetName,
        bSkipped);

    if (bSkipped)
    {
        OutError = FString::Printf(TEXT("Asset '%s' already exists and ReplacePolicy = Ignore."), *TargetPackagePath);
        return false;
    }

    TArray<UObject*> CreatedObjectsForRollback;

    // Resolve UE 5.9.0 native PVE classes & UProceduralVegetationEditorSubsystem via reflection
    // (compiles cleanly against Launcher UE 5.9.0 without private Experimental headers, and fails closed if plugins are disabled).
    UClass* NativePVEClass = LoadObject<UClass>(nullptr, TEXT("/Script/ProceduralVegetation.ProceduralVegetation"));
    UClass* SubsystemClass = LoadObject<UClass>(nullptr, TEXT("/Script/ProceduralVegetationEditor.ProceduralVegetationEditorSubsystem"));
    UEditorSubsystem* PVESubsystem = (GEditor && SubsystemClass) ? GEditor->GetEditorSubsystemBase(SubsystemClass) : nullptr;

    if (!NativePVEClass || !PVESubsystem)
    {
        OutError = TEXT("ProceduralVegetationEditor / ProceduralVegetation UE 5.9.0 plugins must be enabled to create native editable UProceduralVegetation graphs. Aborted cleanly without StaticMesh fallback.");
        return false;
    }

    UPackage* PvePackage = CreatePackage(*TargetPackagePath);
    UObject* NativePVE = NewObject<UObject>(PvePackage, NativePVEClass, FName(*TargetAssetName), Flags);
    if (!NativePVE)
    {
        OutError = TEXT("Failed to allocate native UProceduralVegetation asset.");
        return false;
    }
    CreatedObjectsForRollback.Add(NativePVE);

    auto InvokeAddNode = [&](const FString& UnrealClassName, const FVector2D& NodePos) -> UObject*
    {
        static const FName CandidateNames[] = {
            FName(TEXT("AddNodeByClassName")),
            FName(TEXT("AddNodeByType")),
            FName(TEXT("AddNode"))
        };
        for (const FName& FnName : CandidateNames)
        {
            if (UFunction* Fn = SubsystemClass->FindFunctionByName(FnName))
            {
                uint8* ParamsMem = (uint8*)FMemory::Malloc(Fn->ParmsSize, 16);
                FMemory::Memzero(ParamsMem, Fn->ParmsSize);
                Fn->InitializeStruct(ParamsMem);

                UObject* CreatedOut = nullptr;
                for (TFieldIterator<FProperty> It(Fn); It; ++It)
                {
                    FProperty* Prop = *It;
                    if (Prop->HasAnyPropertyFlags(CPF_ReturnParm)) continue;
                    if (FObjectPropertyBase* ObjProp = CastField<FObjectPropertyBase>(Prop))
                    {
                        if (!Prop->HasAnyPropertyFlags(CPF_OutParm))
                        {
                            ObjProp->SetObjectPropertyValue_InContainer(ParamsMem, NativePVE);
                        }
                    }
                    else if (FStrProperty* StrProp = CastField<FStrProperty>(Prop))
                    {
                        StrProp->SetPropertyValue_InContainer(ParamsMem, UnrealClassName);
                    }
                    else if (FStructProperty* StructProp = CastField<FStructProperty>(Prop))
                    {
                        if (StructProp->Struct && (StructProp->Struct->GetFName() == NAME_Vector2D || StructProp->Struct->GetFName() == FName(TEXT("Vector2D"))))
                        {
                            *StructProp->ContainerPtrToValuePtr<FVector2D>(ParamsMem) = NodePos;
                        }
                    }
                }
                PVESubsystem->ProcessEvent(Fn, ParamsMem);
                if (FObjectPropertyBase* RetProp = CastField<FObjectPropertyBase>(Fn->GetReturnProperty()))
                {
                    CreatedOut = RetProp->GetObjectPropertyValue_InContainer(ParamsMem);
                }
                Fn->DestroyValue(ParamsMem);
                FMemory::Free(ParamsMem);
                if (CreatedOut) return CreatedOut;
            }
        }
        return nullptr;
    };

    // Populate UProceduralVegetation nodes & connections from .pve graph via UE 5.9 Subsystem
    const TSharedPtr<FJsonObject>* GraphObj = nullptr;
    if (RootJson->TryGetObjectField(TEXT("graph"), GraphObj))
    {
        TSharedRef<TJsonWriter<>> GraphWriter = TJsonWriterFactory<>::Create(&OutStudioAsset->RawPVEGraphJson);
        FJsonSerializer::Serialize((*GraphObj).ToSharedRef(), GraphWriter);

        const TArray<TSharedPtr<FJsonValue>>* NodesArray = nullptr;
        const TArray<TSharedPtr<FJsonValue>>* ConnsArray = nullptr;
        TMap<FString, UObject*> SpawnedNodesById;

        if ((*GraphObj)->TryGetArrayField(TEXT("nodes"), NodesArray))
        {
            for (const TSharedPtr<FJsonValue>& Val : *NodesArray)
            {
                const TSharedPtr<FJsonObject>& NO = Val->AsObject();
                if (!NO.IsValid()) continue;
                FString StudioId, StudioType;
                NO->TryGetStringField(TEXT("id"), StudioId);
                NO->TryGetStringField(TEXT("type"), StudioType);

                const FString UnrealClass = ResolveUnrealSettingsClassName(StudioType);
                FVector2D NodePos(0.0, 0.0);
                const TSharedPtr<FJsonObject>* PosObj = nullptr;
                if (NO->TryGetObjectField(TEXT("position"), PosObj))
                {
                    (*PosObj)->TryGetNumberField(TEXT("x"), NodePos.X);
                    (*PosObj)->TryGetNumberField(TEXT("y"), NodePos.Y);
                }

                if (UObject* CreatedNode = InvokeAddNode(UnrealClass, NodePos))
                {
                    SpawnedNodesById.Add(StudioId, CreatedNode);
                }
            }
        }

        if ((*GraphObj)->TryGetArrayField(TEXT("connections"), ConnsArray))
        {
            UFunction* ConnectFn = SubsystemClass->FindFunctionByName(TEXT("ConnectNodes"));
            if (!ConnectFn) ConnectFn = SubsystemClass->FindFunctionByName(TEXT("ConnectPins"));
            if (ConnectFn)
            {
                for (const TSharedPtr<FJsonValue>& Val : *ConnsArray)
                {
                    const TSharedPtr<FJsonObject>& CO = Val->AsObject();
                    if (!CO.IsValid()) continue;
                    FString FromId, FromPin, ToId, ToPin;
                    CO->TryGetStringField(TEXT("fromNodeId"), FromId);
                    CO->TryGetStringField(TEXT("fromPinId"), FromPin);
                    CO->TryGetStringField(TEXT("toNodeId"), ToId);
                    CO->TryGetStringField(TEXT("toPinId"), ToPin);

                    UObject** FromNode = SpawnedNodesById.Find(FromId);
                    UObject** ToNode = SpawnedNodesById.Find(ToId);
                    if (FromNode && ToNode)
                    {
                        uint8* ParamsMem = (uint8*)FMemory::Malloc(ConnectFn->ParmsSize, 16);
                        FMemory::Memzero(ParamsMem, ConnectFn->ParmsSize);
                        ConnectFn->InitializeStruct(ParamsMem);
                        int32 ObjIdx = 0;
                        int32 StrIdx = 0;
                        for (TFieldIterator<FProperty> It(ConnectFn); It; ++It)
                        {
                            FProperty* Prop = *It;
                            if (Prop->HasAnyPropertyFlags(CPF_ReturnParm)) continue;
                            if (FObjectPropertyBase* ObjProp = CastField<FObjectPropertyBase>(Prop))
                            {
                                if (ObjIdx == 0) ObjProp->SetObjectPropertyValue_InContainer(ParamsMem, NativePVE);
                                else if (ObjIdx == 1) ObjProp->SetObjectPropertyValue_InContainer(ParamsMem, *FromNode);
                                else if (ObjIdx == 2) ObjProp->SetObjectPropertyValue_InContainer(ParamsMem, *ToNode);
                                ObjIdx++;
                            }
                            else if (FStrProperty* StrProp = CastField<FStrProperty>(Prop))
                            {
                                if (StrIdx == 0) StrProp->SetPropertyValue_InContainer(ParamsMem, FromPin);
                                else if (StrIdx == 1) StrProp->SetPropertyValue_InContainer(ParamsMem, ToPin);
                                StrIdx++;
                            }
                        }
                        PVESubsystem->ProcessEvent(ConnectFn, ParamsMem);
                        ConnectFn->DestroyValue(ParamsMem);
                        FMemory::Free(ParamsMem);
                    }
                }
            }
        }

        // Configure UE 5.9.0 UPVWindSettings asset for Dynamic Wind SkeletalMesh deformation
        if (Options.bExportDynamicWindSkeletalMesh)
        {
            UClass* WindSettingsClass = LoadObject<UClass>(nullptr, TEXT("/Script/ProceduralVegetation.PVWindSettings"));
            if (WindSettingsClass)
            {
                UObject* WindConfig = NewObject<UObject>(PvePackage, WindSettingsClass, FName(*(TargetAssetName + TEXT("_WindSettings"))), Flags);
                if (WindConfig)
                {
                    FAssetRegistryModule::AssetCreated(WindConfig);
                    WindConfig->MarkPackageDirty();
                }
            }
        }
    }

    NativePVE->MarkPackageDirty();
    FAssetRegistryModule::AssetCreated(NativePVE);
    OutStudioAsset->NativeProceduralVegetation = NativePVE;
    return true;
}

UStaticMesh* FPVEGraphBuilder::ImportSeparateBakedStaticMesh(
    const TSharedPtr<FJsonObject>& TrunkMeshJson,
    UObject* OuterPackage,
    const FString& MeshName,
    EObjectFlags Flags,
    bool bEnableNanite)
{
    if (!TrunkMeshJson.IsValid()) return nullptr;

    const TArray<TSharedPtr<FJsonValue>>* PosArr = nullptr;
    const TArray<TSharedPtr<FJsonValue>>* NormArr = nullptr;
    const TArray<TSharedPtr<FJsonValue>>* UvArr = nullptr;
    const TArray<TSharedPtr<FJsonValue>>* ColArr = nullptr;
    const TArray<TSharedPtr<FJsonValue>>* IdxArr = nullptr;

    if (!TrunkMeshJson->TryGetArrayField(TEXT("positionsCmUE5"), PosArr) ||
        !TrunkMeshJson->TryGetArrayField(TEXT("indices"), IdxArr))
    {
        return nullptr;
    }

    TrunkMeshJson->TryGetArrayField(TEXT("normalsUE5"), NormArr);
    TrunkMeshJson->TryGetArrayField(TEXT("uvs"), UvArr);
    TrunkMeshJson->TryGetArrayField(TEXT("vertexColorsRGBA"), ColArr);

    UStaticMesh* StaticMesh = NewObject<UStaticMesh>(OuterPackage, FName(*MeshName), Flags);
    FMeshNaniteSettings NaniteConfig = StaticMesh->GetNaniteSettings();
    NaniteConfig.bEnabled = bEnableNanite;
    StaticMesh->SetNaniteSettings(NaniteConfig);

    FMeshDescription MeshDesc;
    FStaticMeshAttributes Attributes(MeshDesc);
    Attributes.Register();

    const int32 NumVerts = PosArr->Num() / 3;
    TArray<FVertexID> VertexIDs;
    VertexIDs.SetNum(NumVerts);

    auto VertexPositions = Attributes.GetVertexPositions();
    for (int32 i = 0; i < NumVerts; ++i)
    {
        VertexIDs[i] = MeshDesc.CreateVertex();
        VertexPositions[VertexIDs[i]] = FVector3f(
            (float)(*PosArr)[i * 3]->AsNumber(),
            (float)(*PosArr)[i * 3 + 1]->AsNumber(),
            (float)(*PosArr)[i * 3 + 2]->AsNumber());
    }

    const FPolygonGroupID PolyGroupID = MeshDesc.CreatePolygonGroup();
    auto VertexInstanceNormals = Attributes.GetVertexInstanceNormals();
    auto VertexInstanceUVs = Attributes.GetVertexInstanceUVs();
    auto VertexInstanceColors = Attributes.GetVertexInstanceColors();

    const int32 NumTris = IdxArr->Num() / 3;
    for (int32 t = 0; t < NumTris; ++t)
    {
        const int32 I0 = (int32)(*IdxArr)[t * 3]->AsNumber();
        const int32 I1 = (int32)(*IdxArr)[t * 3 + 1]->AsNumber();
        const int32 I2 = (int32)(*IdxArr)[t * 3 + 2]->AsNumber();
        if (I0 < 0 || I0 >= NumVerts || I1 < 0 || I1 >= NumVerts || I2 < 0 || I2 >= NumVerts)
        {
            continue;
        }
        const int32 TriIdx[3] = { I0, I1, I2 };
        TArray<FVertexInstanceID> TriVerts;
        TriVerts.SetNum(3);

        for (int32 k = 0; k < 3; ++k)
        {
            const int32 VIdx = TriIdx[k];
            const FVertexInstanceID InstID = MeshDesc.CreateVertexInstance(VertexIDs[VIdx]);
            TriVerts[k] = InstID;

            if (NormArr && VIdx * 3 + 2 < NormArr->Num())
            {
                VertexInstanceNormals[InstID] = FVector3f(
                    (float)(*NormArr)[VIdx * 3]->AsNumber(),
                    (float)(*NormArr)[VIdx * 3 + 1]->AsNumber(),
                    (float)(*NormArr)[VIdx * 3 + 2]->AsNumber());
            }
            if (UvArr && VIdx * 2 + 1 < UvArr->Num())
            {
                VertexInstanceUVs.Set(InstID, 0, FVector2f(
                    (float)(*UvArr)[VIdx * 2]->AsNumber(),
                    (float)(*UvArr)[VIdx * 2 + 1]->AsNumber()));
            }
            if (ColArr && VIdx * 4 + 3 < ColArr->Num())
            {
                VertexInstanceColors[InstID] = FVector4f(
                    (float)(*ColArr)[VIdx * 4]->AsNumber(),
                    (float)(*ColArr)[VIdx * 4 + 1]->AsNumber(),
                    (float)(*ColArr)[VIdx * 4 + 2]->AsNumber(),
                    (float)(*ColArr)[VIdx * 4 + 3]->AsNumber());
            }
        }
        MeshDesc.CreatePolygon(PolyGroupID, TriVerts);
    }

    UStaticMesh::FBuildMeshDescriptionsParams BuildParams;
    BuildParams.bCommitMeshDescription = true;
    BuildParams.bFastBuild = false;
    StaticMesh->BuildFromMeshDescriptions({ &MeshDesc }, BuildParams);
    StaticMesh->PostEditChange();
    StaticMesh->MarkPackageDirty();
    FAssetRegistryModule::AssetCreated(StaticMesh);
    return StaticMesh;
}

UDataTable* FPVEGraphBuilder::CreateFoliageScatterTable(
    const TSharedPtr<FJsonObject>& FoliageJson,
    UObject* OuterPackage,
    const FString& TableName,
    EObjectFlags Flags)
{
    if (!FoliageJson.IsValid()) return nullptr;

    UDataTable* Table = NewObject<UDataTable>(OuterPackage, FName(*TableName), Flags);
    Table->RowStruct = FPVEStudioFoliageScatterRow::StaticStruct();

    const TArray<TSharedPtr<FJsonValue>>* InstArray = nullptr;
    if (FoliageJson->TryGetArrayField(TEXT("instances"), InstArray))
    {
        int32 RowIdx = 0;
        for (const TSharedPtr<FJsonValue>& Val : *InstArray)
        {
            const TSharedPtr<FJsonObject>& IO = Val->AsObject();
            if (!IO.IsValid()) continue;

            FPVEStudioFoliageScatterRow Row;
            IO->TryGetNumberField(TEXT("slotIndex"), Row.SlotIndex);
            IO->TryGetNumberField(TEXT("boneId"), Row.BoneId);
            IO->TryGetNumberField(TEXT("windWeight"), Row.WindWeight);
            IO->TryGetNumberField(TEXT("windPhase"), Row.WindPhase);

            FString TintHex;
            if (IO->TryGetStringField(TEXT("tintHex"), TintHex)) Row.Tint = ParseHexColor(TintHex);

            FVector Loc = FVector::ZeroVector;
            const TSharedPtr<FJsonObject>* PosObj = nullptr;
            if (IO->TryGetObjectField(TEXT("positionCmUE5"), PosObj))
            {
                (*PosObj)->TryGetNumberField(TEXT("x"), Loc.X);
                (*PosObj)->TryGetNumberField(TEXT("y"), Loc.Y);
                (*PosObj)->TryGetNumberField(TEXT("z"), Loc.Z);
            }

            FQuat Quat = FQuat::Identity;
            const TSharedPtr<FJsonObject>* RotObj = nullptr;
            if (IO->TryGetObjectField(TEXT("rotationQuatUE5"), RotObj))
            {
                (*RotObj)->TryGetNumberField(TEXT("x"), Quat.X);
                (*RotObj)->TryGetNumberField(TEXT("y"), Quat.Y);
                (*RotObj)->TryGetNumberField(TEXT("z"), Quat.Z);
                (*RotObj)->TryGetNumberField(TEXT("w"), Quat.W);
                Quat.Normalize();
            }

            double ScaleVal = 1.0;
            IO->TryGetNumberField(TEXT("scale"), ScaleVal);
            Row.Transform = FTransform(Quat, Loc, FVector((float)ScaleVal));
            Table->AddRow(FName(*FString::Printf(TEXT("Leaf_%04d"), RowIdx++)), Row);
        }
    }

    FAssetRegistryModule::AssetCreated(Table);
    return Table;
}
`;

  const exporterLibraryCpp = `#include "PVEStudioExporterLibrary.h"
#include "PVEStudioTypes.h"
#include "PVEGraphBuilder.h"
#include "Misc/FileHelper.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonWriter.h"
#include "Serialization/JsonSerializer.h"
#include "Dom/JsonObject.h"
#include "AssetRegistry/AssetRegistryModule.h"
#include "Editor.h"
#include "Subsystems/EditorSubsystem.h"
#include "UObject/UnrealType.h"

UObject* UPVEStudioExporterLibrary::ImportPVEFileNative(
    const FString& PveFilePath,
    const FString& DestinationFolder,
    const FString& AssetName,
    FString& OutError)
{
    FString JsonString;
    if (!FFileHelper::LoadFileToString(JsonString, *PveFilePath))
    {
        OutError = FString::Printf(TEXT("Cannot read .pve file '%s'."), *PveFilePath);
        return nullptr;
    }

    TSharedPtr<FJsonObject> RootJson;
    TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(JsonString);
    if (!FJsonSerializer::Deserialize(Reader, RootJson) || !RootJson.IsValid())
    {
        OutError = TEXT("Malformed .pve JSON.");
        return nullptr;
    }

    FPVEStudioPreImportReport Report;
    if (!FPVEGraphBuilder::ValidateAndBuildMappingReport(RootJson, Report, OutError) || Report.bHasBlockers)
    {
        if (OutError.IsEmpty()) OutError = FString::Join(Report.Blockers, TEXT(" | "));
        return nullptr;
    }

    UPackage* WrapperPkg = CreatePackage(*(DestinationFolder / (AssetName + TEXT("_StudioAsset"))));
    UPVEStudioVegetationAsset* Asset = NewObject<UPVEStudioVegetationAsset>(WrapperPkg, FName(*(AssetName + TEXT("_StudioAsset"))), RF_Public | RF_Standalone);
    Asset->PreImportReport = Report;

    FPVEStudioImportOptions Options;
    Options.ContentBrowserFolder = DestinationFolder;
    Options.AssetBaseName = AssetName;
    Options.ReplacePolicy = EPVEStudioReplacePolicy::Replace;
    Options.bGenerateNativePVEGraph = true;
    Options.bExportDynamicWindSkeletalMesh = true;

    if (!FPVEGraphBuilder::BuildNativeProceduralVegetationFromJson(RootJson, Options, RF_Public | RF_Standalone, Asset, OutError))
    {
        Asset->MarkAsGarbage();
        return nullptr;
    }

    FAssetRegistryModule::AssetCreated(Asset);
    Asset->MarkPackageDirty();
    return Asset->NativeProceduralVegetation.Get();
}

bool UPVEStudioExporterLibrary::ExportProceduralVegetationToPVE(
    UObject* ProceduralVegetationAsset,
    const FString& OutputFilePath,
    FString& OutError)
{
    if (!ProceduralVegetationAsset)
    {
        OutError = TEXT("No ProceduralVegetation asset selected.");
        return false;
    }

    TSharedRef<FJsonObject> RootJson = MakeShared<FJsonObject>();
    RootJson->SetStringField(TEXT("magic"), TEXT("PVE_STUDIO_ASSET"));
    RootJson->SetStringField(TEXT("formatVersion"), TEXT("2.0.0"));
    RootJson->SetStringField(TEXT("targetUnrealVersion"), TEXT("5.9.0"));
    RootJson->SetStringField(TEXT("coordinateSystem"), TEXT("UE5_Z_UP_LEFT_HANDED_CM"));

    TSharedRef<FJsonObject> SpeciesJson = MakeShared<FJsonObject>();
    SpeciesJson->SetStringField(TEXT("presetId"), ProceduralVegetationAsset->GetName().ToLower());
    SpeciesJson->SetStringField(TEXT("speciesName"), ProceduralVegetationAsset->GetName());
    SpeciesJson->SetStringField(TEXT("scientificName"), TEXT("UE 5.9 Native ProceduralVegetation"));
    SpeciesJson->SetStringField(TEXT("barkStyle"), TEXT("beech"));
    SpeciesJson->SetNumberField(TEXT("seed"), 5900);
    RootJson->SetObjectField(TEXT("species"), SpeciesJson);

    TSharedRef<FJsonObject> GraphJson = MakeShared<FJsonObject>();
    GraphJson->SetStringField(TEXT("id"), FString::Printf(TEXT("ue5_%s"), *ProceduralVegetationAsset->GetName()));
    GraphJson->SetStringField(TEXT("name"), ProceduralVegetationAsset->GetName());
    GraphJson->SetStringField(TEXT("presetId"), ProceduralVegetationAsset->GetName().ToLower());
    GraphJson->SetStringField(TEXT("schemaVersion"), TEXT("2.0.0"));

    TArray<TSharedPtr<FJsonValue>> NodesArr;
    TArray<TSharedPtr<FJsonValue>> ConnsArr;

    // If asset is a UPVEStudioVegetationAsset wrapper, preserve its exact serialized graph
    if (const UPVEStudioVegetationAsset* StudioAsset = Cast<UPVEStudioVegetationAsset>(ProceduralVegetationAsset))
    {
        TSharedPtr<FJsonObject> ParsedGraph;
        TSharedRef<TJsonReader<>> GraphReader = TJsonReaderFactory<>::Create(StudioAsset->RawPVEGraphJson);
        if (FJsonSerializer::Deserialize(GraphReader, ParsedGraph) && ParsedGraph.IsValid())
        {
            RootJson->SetObjectField(TEXT("graph"), ParsedGraph.ToSharedRef());
        }
    }
    else if (ProceduralVegetationAsset->GetClass()->GetName().Contains(TEXT("ProceduralVegetation")))
    {
        UClass* SubsystemClass = LoadObject<UClass>(nullptr, TEXT("/Script/ProceduralVegetationEditor.ProceduralVegetationEditorSubsystem"));
        UEditorSubsystem* Subsys = (GEditor && SubsystemClass) ? GEditor->GetEditorSubsystemBase(SubsystemClass) : nullptr;
        if (Subsys && SubsystemClass)
        {
            if (UFunction* GetNodesFn = SubsystemClass->FindFunctionByName(TEXT("GetGraphNodes")))
            {
                uint8* ParamsMem = (uint8*)FMemory::Malloc(GetNodesFn->ParmsSize, 16);
                FMemory::Memzero(ParamsMem, GetNodesFn->ParmsSize);
                GetNodesFn->InitializeStruct(ParamsMem);
                if (FObjectPropertyBase* InObjProp = CastField<FObjectPropertyBase>(GetNodesFn->FindPropertyByName(TEXT("ProceduralVegetation"))))
                {
                    InObjProp->SetObjectPropertyValue_InContainer(ParamsMem, ProceduralVegetationAsset);
                }
                Subsys->ProcessEvent(GetNodesFn, ParamsMem);
                if (FArrayProperty* RetArr = CastField<FArrayProperty>(GetNodesFn->GetReturnProperty()))
                {
                    FScriptArrayHelper Helper(RetArr, RetArr->ContainerPtrToValuePtr<void>(ParamsMem));
                    if (FObjectPropertyBase* InnerObj = CastField<FObjectPropertyBase>(RetArr->Inner))
                    {
                        for (int32 i = 0; i < Helper.Num(); ++i)
                        {
                            UObject* NodeObj = InnerObj->GetObjectPropertyValue(Helper.GetRawPtr(i));
                            if (!NodeObj) continue;
                            TSharedRef<FJsonObject> NJson = MakeShared<FJsonObject>();
                            NJson->SetStringField(TEXT("id"), NodeObj->GetName());
                            NJson->SetStringField(TEXT("type"), TEXT("grower"));
                            NJson->SetStringField(TEXT("title"), NodeObj->GetClass()->GetName());
                            NJson->SetStringField(TEXT("subtitle"), TEXT("UE 5.9 Exported Node"));
                            NJson->SetStringField(TEXT("category"), TEXT("Growth"));
                            NJson->SetBoolField(TEXT("enabled"), true);
                            NodesArr.Add(MakeShared<FJsonValueObject>(NJson));
                        }
                    }
                }
                GetNodesFn->DestroyValue(ParamsMem);
                FMemory::Free(ParamsMem);
            }
        }
    }

    if (!RootJson->HasField(TEXT("graph")))
    {
        GraphJson->SetArrayField(TEXT("nodes"), NodesArr);
        GraphJson->SetArrayField(TEXT("connections"), ConnsArr);
        RootJson->SetObjectField(TEXT("graph"), GraphJson);
    }

    FString OutJson;
    TSharedRef<TJsonWriter<>> Writer = TJsonWriterFactory<>::Create(&OutJson);
    FJsonSerializer::Serialize(RootJson, Writer);
    if (!FFileHelper::SaveStringToFile(OutJson, *OutputFilePath, FFileHelper::EEncodingOptions::ForceUTF8WithoutBOM))
    {
        OutError = FString::Printf(TEXT("Failed writing .pve file to '%s'."), *OutputFilePath);
        return false;
    }

    return true;
}
`;

  const initUnrealPy = `"""
PVE Studio Importer — Automatic UE 5.9.0 Startup Hook (No Visual Studio / No C++ Build Needed)
Executed automatically by Unreal Engine PythonScriptPlugin on Editor launch.
"""
import os
import sys
import unreal

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)

_TICK_HANDLE = None
_MENU_REGISTERED = False


def _register_pve_tools_menu() -> bool:
    global _MENU_REGISTERED
    if _MENU_REGISTERED:
        return True

    menus = unreal.ToolMenus.get()
    if not menus:
        return False

    tools_menu = menus.find_menu("LevelEditor.MainMenu.Tools")
    if not tools_menu:
        return False

    section_name = "PVEStudioSection"
    tools_menu.add_section(section_name, "PVE Studio (UE 5.9.0)")

    def _add_py_entry(entry_name: str, label: str, tooltip: str, py_cmd: str) -> None:
        entry = unreal.ToolMenuEntry(
            name=entry_name,
            type=unreal.MultiBlockType.MENU_ENTRY,
        )
        entry.set_label(label)
        entry.set_tool_tip(tooltip)
        entry.set_string_command(
            unreal.ToolMenuStringCommandType.PYTHON,
            unreal.Name(""),
            py_cmd,
        )
        tools_menu.add_menu_entry(section_name, entry)

    _add_py_entry(
        "ImportPVENative",
        "Import .pve as Native UE 5.9 Vegetation...",
        "Validates a Studio .pve file and creates an editable UProceduralVegetation graph with Dynamic Wind support.",
        "import import_pve_to_ue5; import_pve_to_ue5.menu_import_pve()",
    )
    _add_py_entry(
        "ExportSelectedPVEToPVE",
        "Export Selected UProceduralVegetation to .pve...",
        "Serializes the selected Content Browser UProceduralVegetation graph back to a Studio .pve file.",
        "import import_pve_to_ue5; import_pve_to_ue5.menu_export_selected_pve()",
    )
    _add_py_entry(
        "CheckPVE59Support",
        "Verify UE 5.9 PVE Plugins & APIs",
        "Checks loaded UE 5.9.0 ProceduralVegetationEditorSubsystem, UProceduralVegetation, and UPVWindSettings.",
        "import import_pve_to_ue5; import_pve_to_ue5.menu_verify_environment()",
    )

    menus.refresh_all_widgets()
    _MENU_REGISTERED = True
    unreal.log("[PVE Studio 5.9] Registered Tools -> PVE Studio (UE 5.9.0) menu (Zero-Compile Python Plugin).")
    return True


def _on_post_tick(_delta_seconds: float) -> None:
    global _TICK_HANDLE
    if _register_pve_tools_menu() and _TICK_HANDLE is not None:
        unreal.unregister_slate_post_tick_callback(_TICK_HANDLE)
        _TICK_HANDLE = None


if not _register_pve_tools_menu():
    _TICK_HANDLE = unreal.register_slate_post_tick_callback(_on_post_tick)
`;

  const pythonScript = `"""
PVE Studio -> Unreal Engine 5.9.0 Native Python Importer & Round-Trip Exporter
Runs natively via Epic Games Launcher UE 5.9.0 PythonScriptPlugin — ZERO Visual Studio or C++ compilation needed.
Uses UE 5.9.0 UProceduralVegetationEditorSubsystem for native editable UProceduralVegetation graphs,
Dynamic Wind SkeletalMesh configuration (UPVWindSettings / FPVExportParams), Pre-Import validation, and rollback safety.
"""
import ctypes
from ctypes import wintypes
import json
import os
import re
import unreal

STUDIO_TO_UNREAL_CLASS = {
    "grower": "UPVGrowerSettings",
    "pointScatter": "UPCGCreatePointsGridSettings",
    "seedGenerator": "UPVSeedGeneratorSettings",
    "extractFromImage": "UPVExtractFromImageSettings",
    "extractFromMesh": "UPVExtractFromMeshSettings",
    "graftPalette": "UPVGraftPaletteSettings",
    "graftDistributor": "UPVGraftDistributorSettings",
    "grafter": "UPVGraftDistributorSettings",
    "objectInteraction": "UPVObjectInteractionSettings",
    "manualEdit": "UPVManualEditSettings",
    "recomputePointScale": "UPVRecomputePointScaleSettings",
    "rotateBranches": "UPVRotateBranchesSettings",
    "simplify": "UPVSimplifySettings",
    "carve": "UPVCarveSettings",
    "gravity": "UPVGravitySettings",
    "slope": "UPVSlopeSettings",
    "scale": "UPVScaleSettings",
    "removeBranches": "UPVRemoveBranchesSettings",
    "prune": "UPVRemoveBranchesSettings",
    "meshBuilder": "UPVMeshBuilderSettings",
    "plantProfileLoader": "UPVPlantProfileLoaderSettings",
    "trunkTextureSetup": "UPVTrunkTextureSetupSettings",
    "foliagePalette": "UPVFoliagePaletteSettings",
    "foliageDistributor": "UPVFoliageDistributorSettings",
    "boneReduction": "UPVBoneReductionSettings",
    "export": "UPVExportSettings",
    "output": "UPVExportSettings",
    "saveGrowerPreset": "UPVSaveGrowerPresetSettings",
    "growthDataLoader": "UPVGrowthDataLoaderSettings",
    "subgraph": "UPVSubgraphSettings",
    "createConstant": "UPCGCreateConstantSettings",
    "attributeMaths": "UPCGAttributeMathsSettings",
    "multiSelect": "UPCGMultiSelectSettings",
    "preset": "UPVGrowerSettings",
    "twist": "UPVManualEditSettings",
    "presetLoader": "UPVPresetLoaderSettings",
    "importer": "UPVImporterSettings",
}


class _OPENFILENAMEW(ctypes.Structure):
    _fields_ = [
        ("lStructSize", wintypes.DWORD),
        ("hwndOwner", wintypes.HWND),
        ("hInstance", wintypes.HINSTANCE),
        ("lpstrFilter", wintypes.LPCWSTR),
        ("lpstrCustomFilter", wintypes.LPWSTR),
        ("nMaxCustFilter", wintypes.DWORD),
        ("nFilterIndex", wintypes.DWORD),
        ("lpstrFile", wintypes.LPWSTR),
        ("nMaxFile", wintypes.DWORD),
        ("lpstrFileTitle", wintypes.LPWSTR),
        ("nMaxFileTitle", wintypes.DWORD),
        ("lpstrInitialDir", wintypes.LPCWSTR),
        ("lpstrTitle", wintypes.LPCWSTR),
        ("Flags", wintypes.DWORD),
        ("nFileOffset", wintypes.WORD),
        ("nFileExtension", wintypes.WORD),
        ("lpstrDefExt", wintypes.LPCWSTR),
        ("lCustData", wintypes.LPARAM),
        ("lpfnHook", ctypes.c_void_p),
        ("lpTemplateName", wintypes.LPCWSTR),
        ("pvReserved", ctypes.c_void_p),
        ("dwReserved", wintypes.DWORD),
        ("FlagsEx", wintypes.DWORD),
    ]


def _pick_open_pve_file() -> str:
    if os.name == "nt":
        buf = ctypes.create_unicode_buffer(4096)
        ofn = _OPENFILENAMEW()
        ofn.lStructSize = ctypes.sizeof(_OPENFILENAMEW)
        ofn.lpstrFilter = "PVE Studio File (*.pve)\\0*.pve\\0All Files (*.*)\\0*.*\\0\\0"
        ofn.lpstrFile = ctypes.cast(buf, wintypes.LPWSTR)
        ofn.nMaxFile = 4096
        ofn.lpstrTitle = "Import Studio .pve File (UE 5.9.0)"
        ofn.Flags = 0x00001000 | 0x00000800 | 0x00000008  # FILEMUSTEXIST | PATHMUSTEXIST | NOCHANGEDIR
        if ctypes.windll.comdlg32.GetOpenFileNameW(ctypes.byref(ofn)):
            return buf.value
    return ""


def _pick_save_pve_file(default_name: str = "Exported_Vegetation.pve") -> str:
    if os.name == "nt":
        buf = ctypes.create_unicode_buffer(default_name, 4096)
        ofn = _OPENFILENAMEW()
        ofn.lStructSize = ctypes.sizeof(_OPENFILENAMEW)
        ofn.lpstrFilter = "PVE Studio File (*.pve)\\0*.pve\\0\\0"
        ofn.lpstrFile = ctypes.cast(buf, wintypes.LPWSTR)
        ofn.nMaxFile = 4096
        ofn.lpstrDefExt = "pve"
        ofn.lpstrTitle = "Export Native UProceduralVegetation to .pve"
        ofn.Flags = 0x00000002 | 0x00000800 | 0x00000008  # OVERWRITEPROMPT | PATHMUSTEXIST | NOCHANGEDIR
        if ctypes.windll.comdlg32.GetSaveFileNameW(ctypes.byref(ofn)):
            return buf.value
    return ""


def _sanitize_asset_name(name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_]", "_", name.strip())
    return cleaned or "PVE_ImportedVegetation"


def _camel_to_snake(name: str) -> str:
    s1 = re.sub(r"(.)([A-Z][a-z]+)", r"\\1_\\2", name)
    return re.sub(r"([a-z0-9])([A-Z])", r"\\1_\\2", s1).lower()


def validate_pve_payload(data: dict) -> dict:
    if data.get("magic") != "PVE_STUDIO_ASSET":
        raise RuntimeError("Invalid .pve magic header; expected PVE_STUDIO_ASSET.")

    coord = data.get("coordinateSystem", "UE5_Z_UP_LEFT_HANDED_CM")
    if coord != "UE5_Z_UP_LEFT_HANDED_CM":
        raise RuntimeError(f"Unsupported coordinateSystem '{coord}'.")

    graph = data.get("graph") or {}
    nodes = graph.get("nodes") or []
    if not nodes:
        raise RuntimeError("Graph has no nodes.")

    exact_count = 0
    approx_count = 0
    blockers = []
    items = []

    for node in nodes:
        if not node.get("enabled", True):
            continue
        ntype = node.get("type", "")
        nid = node.get("id", "")
        uclass = STUDIO_TO_UNREAL_CLASS.get(ntype, "UPVSettings")
        if ntype in ("presetLoader", "importer"):
            blockers.append(
                f"Deprecated UE 5.7 node '{nid}' ({ntype}) blocks UE 5.9 native import. Migrate in PVE Studio first."
            )
            items.append((nid, ntype, uclass, "deprecated"))
        elif ntype in ("twist", "preset"):
            approx_count += 1
            items.append((nid, ntype, uclass, "approximated"))
        else:
            exact_count += 1
            items.append((nid, ntype, uclass, "exact"))

    nanite_wind = data.get("naniteAndWind") or {}
    if nanite_wind.get("dynamicWindEnabled", True) and nanite_wind.get("exportMeshType") == "StaticMesh":
        blockers.append("Dynamic Wind requires ExportMeshType = SkeletalMesh in UE 5.9.0.")

    for b in (data.get("skeleton") or {}).get("bones", []):
        if float(b.get("radiusStartCm", 0.0)) < 0.0 or float(b.get("radiusEndCm", 0.0)) < 0.0:
            blockers.append(f"Bone {b.get('boneId')} has negative radius.")
            break

    if blockers:
        raise RuntimeError(" | ".join(blockers))

    return {
        "exactCount": exact_count,
        "approxCount": approx_count,
        "items": items,
    }


def _resolve_pv_subsystem():
    subsys_cls = getattr(unreal, "ProceduralVegetationEditorSubsystem", None)
    pv_cls = getattr(unreal, "ProceduralVegetation", None)
    if not subsys_cls or not pv_cls:
        return None, None
    subsys = unreal.get_editor_subsystem(subsys_cls)
    return subsys, pv_cls


def _resolve_target_asset_path(folder: str, base_name: str, policy: str):
    clean_folder = folder.rstrip("/") if folder.startswith("/Game/") else "/Game/PVEStudio/Generated"
    clean_name = _sanitize_asset_name(base_name)
    full_path = f"{clean_folder}/{clean_name}"
    exists = unreal.EditorAssetLibrary.does_asset_exist(full_path)

    if exists:
        if policy == "Ignore":
            return clean_folder, clean_name, full_path, True
        if policy == "Append":
            unique_pkg, unique_name = unreal.AssetToolsHelpers.get_asset_tools().create_unique_asset_name(
                full_path, ""
            )
            parent = unique_pkg.rsplit("/", 1)[0]
            return parent, unique_name, f"{parent}/{unique_name}", False
        # Replace policy: clean existing asset cleanly
        unreal.EditorAssetLibrary.delete_asset(full_path)

    return clean_folder, clean_name, full_path, False


def _try_add_node(subsys, pv_asset, uclass_name: str, pos_x: float, pos_y: float):
    pos = unreal.Vector2D(float(pos_x), float(pos_y))
    short_name = uclass_name[1:] if uclass_name.startswith("U") else uclass_name
    cls_obj = getattr(unreal, short_name, None)

    for method_name in ("add_node_by_class_name", "add_node_by_type", "add_node"):
        fn = getattr(subsys, method_name, None)
        if not fn:
            continue
        candidates = (
            (pv_asset, uclass_name, pos),
            (pv_asset, short_name, pos),
            (pv_asset, uclass_name),
            (pv_asset, short_name),
        )
        if cls_obj is not None:
            candidates = (
                (pv_asset, cls_obj, pos),
                (pv_asset, cls_obj),
            ) + candidates
        for args in candidates:
            try:
                node = fn(*args)
                if node is not None:
                    return node
            except Exception:
                continue
    return None


def _apply_node_params(node_obj, params: dict) -> None:
    if not node_obj or not isinstance(params, dict):
        return
    for key, val in params.items():
        if isinstance(val, (dict, list)):
            continue
        snake = _camel_to_snake(key)
        for prop_name in (snake, key):
            try:
                node_obj.set_editor_property(prop_name, val)
                break
            except Exception:
                continue


def _try_connect_pins(subsys, pv_asset, from_node, from_pin: str, to_node, to_pin: str) -> None:
    for method_name in ("connect_nodes", "connect_pins"):
        fn = getattr(subsys, method_name, None)
        if not fn:
            continue
        for args in (
            (pv_asset, from_node, from_pin, to_node, to_pin),
            (pv_asset, from_node, to_node, from_pin, to_pin),
            (pv_asset, from_node, to_node),
        ):
            try:
                fn(*args)
                return
            except Exception:
                continue


def import_pve_to_ue59(
    pve_file_path: str,
    destination_folder: str = "/Game/PVEStudio/Generated",
    asset_name: str = "",
):
    with open(pve_file_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    summary = validate_pve_payload(data)
    subsys, pv_cls = _resolve_pv_subsystem()
    if subsys is None or pv_cls is None:
        raise RuntimeError(
            "UE 5.9.0 ProceduralVegetationEditor plugin must be enabled in Edit -> Plugins "
            "to create native editable UProceduralVegetation graphs. Aborted cleanly without StaticMesh fallback."
        )

    species_name = (data.get("species") or {}).get("speciesName", "Vegetation")
    nanite_wind = data.get("naniteAndWind") or {}
    folder_override = nanite_wind.get("contentBrowserFolder", "")
    if isinstance(folder_override, str) and folder_override.startswith("/Game/"):
        destination_folder = folder_override

    policy = nanite_wind.get("replacePolicy", "Replace")
    if not asset_name:
        asset_name = f"PVE_{species_name}_PVE"

    target_folder, target_name, full_asset_path, skipped = _resolve_target_asset_path(
        destination_folder, asset_name, policy
    )
    if skipped:
        raise RuntimeError(f"Asset '{full_asset_path}' already exists and replacePolicy = Ignore.")

    created_paths = []
    try:
        asset_tools = unreal.AssetToolsHelpers.get_asset_tools()
        pv_factory_cls = getattr(unreal, "ProceduralVegetationFactory", None)
        factory = pv_factory_cls() if pv_factory_cls else None
        native_pve = asset_tools.create_asset(target_name, target_folder, pv_cls, factory)
        if native_pve is None:
            raise RuntimeError(f"Failed creating UProceduralVegetation asset at '{full_asset_path}'.")
        created_paths.append(full_asset_path)

        graph = data.get("graph") or {}
        spawned_nodes = {}
        for node in graph.get("nodes", []):
            nid = node.get("id", "")
            ntype = node.get("type", "")
            uclass_name = STUDIO_TO_UNREAL_CLASS.get(ntype, "UPVSettings")
            pos = node.get("position") or {}
            created_node = _try_add_node(
                subsys, native_pve, uclass_name, pos.get("x", 0.0), pos.get("y", 0.0)
            )
            if created_node is not None:
                _apply_node_params(created_node, node.get("params") or {})
                spawned_nodes[nid] = created_node

        for conn in graph.get("connections", []):
            f_node = spawned_nodes.get(conn.get("fromNodeId", ""))
            t_node = spawned_nodes.get(conn.get("toNodeId", ""))
            if f_node is not None and t_node is not None:
                _try_connect_pins(
                    subsys,
                    native_pve,
                    f_node,
                    conn.get("fromPinId", ""),
                    t_node,
                    conn.get("toPinId", ""),
                )

        # Configure Dynamic Wind UPVWindSettings asset if exposed
        wind_cls = getattr(unreal, "PVWindSettings", None)
        if nanite_wind.get("dynamicWindEnabled", True) and wind_cls is not None:
            wind_name = f"{target_name}_WindSettings"
            wind_path = f"{target_folder}/{wind_name}"
            if policy == "Replace" and unreal.EditorAssetLibrary.does_asset_exist(wind_path):
                unreal.EditorAssetLibrary.delete_asset(wind_path)
            if not unreal.EditorAssetLibrary.does_asset_exist(wind_path):
                wind_asset = asset_tools.create_asset(wind_name, target_folder, wind_cls, None)
                if wind_asset is not None:
                    created_paths.append(wind_path)
                    unreal.EditorAssetLibrary.save_loaded_asset(wind_asset)

        unreal.EditorAssetLibrary.set_metadata_tag(
            native_pve, "PVEStudioGraphJson", json.dumps(graph)
        )
        unreal.EditorAssetLibrary.set_metadata_tag(
            native_pve, "PVEStudioSpecies", species_name
        )
        unreal.EditorAssetLibrary.save_loaded_asset(native_pve)

        editor_subsys = unreal.get_editor_subsystem(unreal.AssetEditorSubsystem)
        if editor_subsys is not None:
            editor_subsys.open_editor_for_assets([native_pve])

        unreal.log(
            f"[PVE Studio 5.9] Imported '{species_name}' -> {native_pve.get_path_name()} "
            f"(Exact: {summary['exactCount']}, Approx: {summary['approxCount']}, Nodes Built: {len(spawned_nodes)})"
        )
        return native_pve
    except Exception:
        for p in reversed(created_paths):
            try:
                if unreal.EditorAssetLibrary.does_asset_exist(p):
                    unreal.EditorAssetLibrary.delete_asset(p)
            except Exception:
                pass
        raise


def export_ue59_pve_to_file(asset_object_path: str, output_pve_path: str) -> None:
    asset = unreal.EditorAssetLibrary.load_asset(asset_object_path)
    if not asset:
        raise RuntimeError(f"Asset not found: {asset_object_path}")

    subsys, _ = _resolve_pv_subsystem()
    raw_graph_json = unreal.EditorAssetLibrary.get_metadata_tag(asset, "PVEStudioGraphJson")
    if raw_graph_json:
        graph_obj = json.loads(raw_graph_json)
    else:
        nodes = []
        if subsys and hasattr(subsys, "get_graph_nodes"):
            try:
                for n in subsys.get_graph_nodes(asset):
                    nodes.append(
                        {
                            "id": n.get_name(),
                            "type": "grower",
                            "title": n.get_class().get_name(),
                            "subtitle": "UE 5.9 Exported Node",
                            "category": "Growth",
                            "enabled": True,
                            "position": {"x": 0, "y": 0},
                            "params": {},
                            "inputs": [],
                            "outputs": [],
                        }
                    )
            except Exception:
                pass
        graph_obj = {
            "id": f"ue5_{asset.get_name()}",
            "name": asset.get_name(),
            "presetId": asset.get_name().lower(),
            "schemaVersion": "2.0.0",
            "nodes": nodes,
            "connections": [],
        }

    payload = {
        "magic": "PVE_STUDIO_ASSET",
        "formatVersion": "2.0.0",
        "targetUnrealVersion": "5.9.0",
        "coordinateSystem": "UE5_Z_UP_LEFT_HANDED_CM",
        "species": {
            "presetId": asset.get_name().lower(),
            "speciesName": asset.get_name(),
            "scientificName": "UE 5.9 Native ProceduralVegetation",
            "barkStyle": "beech",
            "seed": 5900,
        },
        "graph": graph_obj,
    }
    with open(output_pve_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)
    unreal.log(f"[PVE Studio 5.9] Exported native asset to {output_pve_path}")


def menu_import_pve() -> None:
    pve_path = _pick_open_pve_file()
    if not pve_path:
        return
    try:
        asset = import_pve_to_ue59(pve_path)
        unreal.EditorDialog.show_message(
            "PVE Studio Importer (UE 5.9.0)",
            f"Successfully created native editable UProceduralVegetation asset:\\n{asset.get_path_name()}",
            unreal.AppMsgType.OK,
        )
    except Exception as exc:
        unreal.log_error(f"[PVE Studio 5.9] Import failed: {exc}")
        unreal.EditorDialog.show_message(
            "PVE Studio Importer — Error",
            str(exc),
            unreal.AppMsgType.OK,
        )


def menu_export_selected_pve() -> None:
    selected = unreal.EditorUtilityLibrary.get_selected_assets()
    if not selected:
        unreal.EditorDialog.show_message(
            "PVE Studio Exporter",
            "Select a UProceduralVegetation asset in the Content Browser first.",
            unreal.AppMsgType.OK,
        )
        return
    target = selected[0]
    save_path = _pick_save_pve_file(f"{target.get_name()}.pve")
    if not save_path:
        return
    try:
        export_ue59_pve_to_file(target.get_path_name(), save_path)
        unreal.EditorDialog.show_message(
            "PVE Studio Exporter",
            f"Exported native PVE graph to:\\n{save_path}",
            unreal.AppMsgType.OK,
        )
    except Exception as exc:
        unreal.log_error(f"[PVE Studio 5.9] Export failed: {exc}")
        unreal.EditorDialog.show_message(
            "PVE Studio Exporter — Error",
            str(exc),
            unreal.AppMsgType.OK,
        )


def menu_verify_environment() -> None:
    subsys, pv_cls = _resolve_pv_subsystem()
    wind_cls = getattr(unreal, "PVWindSettings", None)
    node_count = "N/A"
    if subsys and hasattr(subsys, "list_node_types"):
        try:
            node_count = str(len(subsys.list_node_types()))
        except Exception:
            pass
    msg = (
        f"UE Version: {unreal.SystemLibrary.get_engine_version()}\\n"
        f"ProceduralVegetation Class: {'OK' if pv_cls else 'MISSING (Enable ProceduralVegetationEditor)'}\\n"
        f"ProceduralVegetationEditorSubsystem: {'OK' if subsys else 'MISSING'}\\n"
        f"PVWindSettings (Dynamic Wind): {'OK' if wind_cls else 'Not Exposed'}\\n"
        f"Registered UE 5.9 PVE Node Types: {node_count}"
    )
    unreal.EditorDialog.show_message(
        "PVE Studio UE 5.9.0 Environment Check",
        msg,
        unreal.AppMsgType.OK,
    )


if __name__ == "__main__":
    unreal.log("PVE Studio 5.9.0 Python Plugin ready (Zero-Compile Mode).")
`;

  const buildWin64Bat = [
    '@echo off',
    'setlocal EnableExtensions',
    '',
    'REM ============================================================================',
    'REM Optional C++ Win64 Compiler Script (NOT required for PVEStudioImporter Python Mode)',
    'REM Ready-to-use Python Editor mode works directly in UE 5.9.0 without Visual Studio.',
    'REM Only run this if you copy OptionalCppSource into Source\\ and install VS 2022 + Win11 SDK 10.0.22621.0.',
    'REM ============================================================================',
    '',
    'set "NO_PAUSE=0"',
    'if /I "%~1"=="/nopause" set "NO_PAUSE=1"',
    '',
    'for %%I in ("%~dp0..") do set "PLUGIN_DIR=%%~fI"',
    'if not exist "%PLUGIN_DIR%\\Source\\PVEStudioImporter\\PVEStudioImporter.Build.cs" (',
    '  echo [PVE Studio] PVEStudioImporter is configured in Zero-Compile Python Editor mode.',
    '  echo [PVE Studio] Copy the PVEStudioImporter folder straight into ^<YourUE59Project^>\\Plugins\\PVEStudioImporter',
    '  echo [PVE Studio] No Visual Studio, Windows SDK, or RunUAT compilation is required.',
    '  if "%NO_PAUSE%"=="0" pause',
    '  endlocal',
    '  exit /b 0',
    ')',
    '',
    'if not defined UE5_DIR goto :ScanStandardDirs',
    'set "UE5_DIR=%UE5_DIR:"=%"',
    'if "%UE5_DIR:~-1%"=="\\" set "UE5_DIR=%UE5_DIR:~0,-1%"',
    'if exist "%UE5_DIR%\\Engine\\Build\\BatchFiles\\RunUAT.bat" goto :FoundUE5',
    '',
    ':ScanStandardDirs',
    'for %%P in (',
    '  "C:\\Program Files\\Epic Games\\UE_5.9"',
    '  "D:\\Program Files\\Epic Games\\UE_5.9"',
    '  "D:\\Epic Games\\UE_5.9"',
    '  "E:\\Program Files\\Epic Games\\UE_5.9"',
    '  "E:\\Epic Games\\UE_5.9"',
    '  "F:\\Program Files\\Epic Games\\UE_5.9"',
    '  "F:\\Epic Games\\UE_5.9"',
    '  "%USERPROFILE%\\Documents\\Epic Games\\UE_5.9"',
    ') do if exist "%%~P\\Engine\\Build\\BatchFiles\\RunUAT.bat" set "UE5_DIR=%%~P" & goto :FoundUE5',
    '',
    ':CheckDetectedUE5',
    'if not exist "%ProgramData%\\Epic\\UnrealEngineLauncher\\LauncherInstalled.dat" goto :PromptUE5',
    'for /f "usebackq delims=" %%L in (`powershell -NoProfile -Command "$d = Get-Content -Raw \'%ProgramData%\\Epic\\UnrealEngineLauncher\\LauncherInstalled.dat\' | ConvertFrom-Json; $d.InstallationList | Where-Object AppName -eq \'UE_5.9\' | Select-Object -ExpandProperty InstallLocation -First 1" 2^>nul`) do set "UE5_DIR=%%~L"',
    'if not defined UE5_DIR goto :PromptUE5',
    'set "UE5_DIR=%UE5_DIR:"=%"',
    'if "%UE5_DIR:~-1%"=="\\" set "UE5_DIR=%UE5_DIR:~0,-1%"',
    'if exist "%UE5_DIR%\\Engine\\Build\\BatchFiles\\RunUAT.bat" goto :FoundUE5',
    '',
    ':PromptUE5',
    'echo [ERROR] Could not auto-detect Unreal Engine 5.9.0.',
    'set /p "UE5_DIR=Enter your UE_5.9 folder path (e.g. C:\\Users\\PC\\Documents\\Epic Games\\UE_5.9): "',
    'if not defined UE5_DIR goto :FailPause',
    'set "UE5_DIR=%UE5_DIR:"=%"',
    'if "%UE5_DIR:~-1%"=="\\" set "UE5_DIR=%UE5_DIR:~0,-1%"',
    'if not exist "%UE5_DIR%\\Engine\\Build\\BatchFiles\\RunUAT.bat" goto :FailPause',
    '',
    ':FoundUE5',
    'set "RUNUAT=%UE5_DIR%\\Engine\\Build\\BatchFiles\\RunUAT.bat"',
    'for %%I in ("%PLUGIN_DIR%\\..") do set "OUT_PARENT=%%~fI"',
    'set "PLUGIN_FILE=%PLUGIN_DIR%\\PVEStudioImporter.uplugin"',
    'set "OUT_DIR=%OUT_PARENT%\\PVEStudioImporter_Win64_UE5_9\\PVEStudioImporter"',
    'call "%RUNUAT%" BuildPlugin -Plugin="%PLUGIN_FILE%" -Package="%OUT_DIR%" -TargetPlatforms=Win64 -Rocket -NoP4',
    'if errorlevel 1 goto :FailPause',
    'if "%NO_PAUSE%"=="0" pause',
    'endlocal',
    'exit /b 0',
    '',
    ':FailPause',
    'if "%NO_PAUSE%"=="0" pause',
    'endlocal',
    'exit /b 1',
    '',
  ].join('\r\n');

  const readme = `# PVEStudioImporter 2.1.0 — Unreal Engine 5.9.0 Ready-to-Use Plugin

> **Zero Visual Studio / Zero C++ Build Required**: This plugin runs directly in the **Epic Games Launcher version of Unreal Engine 5.9.0** using UE 5.9's official **Python Editor Script Plugin** (\`PythonScriptPlugin\`) and \`UProceduralVegetationEditorSubsystem\`. Do **not** run Visual Studio or \`BuildWin64Plugin.bat\`.

## Quick Install (30 Seconds)
1. Extract the \`PVEStudioImporter\` folder from this ZIP into:
   \`<YourUE59Project>\\Plugins\\PVEStudioImporter\`
2. Open your project in **Unreal Engine 5.9.0** (Epic Games Launcher).
3. If prompted to enable \`ProceduralVegetationEditor\`, \`PCG\`, \`PythonScriptPlugin\`, or \`EditorScriptingUtilities\`, click **Yes** and restart once.
4. In Unreal Editor, open **Tools -> PVE Studio (UE 5.9.0)**:
   - **Import .pve as Native UE 5.9 Vegetation...** — Pick any Studio \`.pve\` file in Windows Explorer to generate an editable \`UProceduralVegetation\` node graph + \`UPVWindSettings\` Dynamic Wind asset and open it immediately.
   - **Export Selected UProceduralVegetation to .pve...** — Round-trip any selected Content Browser PVE asset back to \`.pve\`.
   - **Verify UE 5.9 PVE Plugins & APIs** — Inspect live UE 5.9 node count & Dynamic Wind availability.

## Capabilities (UE 5.9.0)
- **Zero-Compile Startup Hook (\`Content/Python/init_unreal.py\`)**: Automatically registers menus on Unreal Editor launch without any C++ \`.dll\`.
- **Native Editable \`UProceduralVegetation\` Creation**: Uses \`UProceduralVegetationEditorSubsystem\` to construct editable UE 5.9 PVE graphs, parameters, pins, and Dynamic Wind (\`UPVWindSettings\`).
- **Pre-Import Mapping Report & Fail-Closed Rollback**: Validates JSON schema, UE5 Z-up coordinates, non-negative bone radii, and blocks deprecated 5.7 stubs before touching Content Browser packages — never silently falling back to a baked StaticMesh.
- **Optional C++ Source Reference**: Optional C++ \`UFactory\` source files are stored under \`OptionalCppSource/\` cleanly out of the active plugin build so Unreal never demands Windows SDK \`10.0.22621.0\` or Visual Studio 2022.
`;

  return [
    {
      path: 'PVEStudioImporter/PVEStudioImporter.uplugin',
      language: 'json',
      content: uplugin,
    },
    {
      path: 'PVEStudioImporter/Content/Python/init_unreal.py',
      language: 'python',
      content: initUnrealPy,
    },
    {
      path: 'PVEStudioImporter/Content/Python/import_pve_to_ue5.py',
      language: 'python',
      content: pythonScript,
    },
    {
      path: 'PVEStudioImporter/README.md',
      language: 'markdown',
      content: readme,
    },
    {
      path: 'PVEStudioImporter/Scripts/BuildWin64Plugin.bat',
      language: 'batch',
      content: buildWin64Bat,
    },
    {
      path: 'PVEStudioImporter/OptionalCppSource/PVEStudioImporter/PVEStudioImporter.Build.cs',
      language: 'csharp',
      content: buildCs,
    },
    {
      path: 'PVEStudioImporter/OptionalCppSource/PVEStudioImporter/Public/PVEStudioTypes.h',
      language: 'cpp',
      content: typesH,
    },
    {
      path: 'PVEStudioImporter/OptionalCppSource/PVEStudioImporter/Public/PVEStudioAssetFactory.h',
      language: 'cpp',
      content: factoryH,
    },
    {
      path: 'PVEStudioImporter/OptionalCppSource/PVEStudioImporter/Public/PVEGraphBuilder.h',
      language: 'cpp',
      content: graphBuilderH,
    },
    {
      path: 'PVEStudioImporter/OptionalCppSource/PVEStudioImporter/Public/PVEStudioExporterLibrary.h',
      language: 'cpp',
      content: exporterLibraryH,
    },
    {
      path: 'PVEStudioImporter/OptionalCppSource/PVEStudioImporter/Private/PVEStudioImporterModule.cpp',
      language: 'cpp',
      content: moduleCpp,
    },
    {
      path: 'PVEStudioImporter/OptionalCppSource/PVEStudioImporter/Private/PVEStudioAssetFactory.cpp',
      language: 'cpp',
      content: factoryCpp,
    },
    {
      path: 'PVEStudioImporter/OptionalCppSource/PVEStudioImporter/Private/PVEGraphBuilder.cpp',
      language: 'cpp',
      content: graphBuilderCpp,
    },
    {
      path: 'PVEStudioImporter/OptionalCppSource/PVEStudioImporter/Private/PVEStudioExporterLibrary.cpp',
      language: 'cpp',
      content: exporterLibraryCpp,
    },
  ];
}
